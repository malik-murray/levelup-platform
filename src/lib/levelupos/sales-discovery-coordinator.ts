// Parallel read-only discovery coordinator. Workers may search and screen independently.
// Qualification, deduplication and ingestion stay centralized and use the existing V2 gates.
import {
    prioritizeOpportunities, sectors, vetOpportunityCandidate, type ResearchBatch, type Sector, type VettedCandidate,
} from './sales-research';
import { planDiscoveryBatches, type DiscoveryBatch } from './sales-discovery';

export const DISCOVERY_INGEST_RPC = 'levelupos_sales_refill' as const;
export const DISCOVERY_INGEST_ROW_CAP = 120;

export type DiscoveryWorkerAssignment = {
    workerId: string;
    sector: Sector;
    readOnly: true;
    writesDatabase: false;
    batches: DiscoveryBatch[];
};

export type ParallelDiscoveryPlan = {
    day: string;
    workers: DiscoveryWorkerAssignment[];
    ingest: 'centralized';
    qualification: 'vetOpportunityCandidate';
};

export type DiscoveryWorkerResult = {
    workerId: string;
    sector: Sector;
    batchId: string;
    candidates: unknown[];
    retrieved: string[];
    opened: string[];
};

export type DiscoveryReject = { batchId: string; workerId: string; reason: string };
export type DiscoveryDuplicate = { batchId: string; domain: string; email: string };

export type CentralQualification = {
    screened: number;
    qualified: VettedCandidate[];
    rejected: DiscoveryReject[];
    duplicates: DiscoveryDuplicate[];
};

export type CentralIngestPlan = {
    writes: 'centralized';
    serialized: true;
    rpc: typeof DISCOVERY_INGEST_RPC;
    screened: number;
    rejected: number;
    duplicates: number;
    rows: VettedCandidate[];
};

const workerIdFor = (sector: Sector) => 'discovery:' + sector.toLowerCase();

export function assignParallelDiscoveryWorkers(day: string, screenTarget?: number): ParallelDiscoveryPlan {
    const batches = planDiscoveryBatches(day, screenTarget);
    return {
        day,
        ingest: 'centralized',
        qualification: 'vetOpportunityCandidate',
        workers: sectors.map(sector => ({
            workerId: workerIdFor(sector),
            sector,
            readOnly: true as const,
            writesDatabase: false as const,
            batches: batches.filter(batch => batch.sector === sector),
        })),
    };
}

function batchFrom(result: DiscoveryWorkerResult): ResearchBatch {
    return {
        candidates: result.candidates,
        retrieved: new Set(result.retrieved),
        opened: new Set(result.opened),
        usage: { search_calls: 0, input_tokens: 0, output_tokens: 0 },
    };
}

function emailOf(candidate: VettedCandidate) {
    return candidate.evidence.contact.destination.trim().toLowerCase();
}

export function qualifyDiscoveryResults(results: DiscoveryWorkerResult[], now: Date): CentralQualification {
    const accepted: { candidate: VettedCandidate; batchId: string }[] = [];
    const rejected: DiscoveryReject[] = [];
    const duplicates: DiscoveryDuplicate[] = [];
    let screened = 0;
    for (const result of results) {
        const batch = batchFrom(result);
        const expectedWorker = workerIdFor(result.sector);
        if (result.workerId !== expectedWorker) {
            screened += result.candidates.length;
            for (let i = 0; i < result.candidates.length; i++) {
                rejected.push({ batchId: result.batchId, workerId: result.workerId, reason: 'Worker sector mismatch' });
            }
            continue;
        }
        for (const candidate of result.candidates) {
            screened++;
            try {
                const vetted = vetOpportunityCandidate(candidate, batch, now);
                if (vetted.evidence.sector !== result.sector) throw new Error('Wrong sector');
                accepted.push({ candidate: vetted, batchId: result.batchId });
            } catch (error) {
                rejected.push({
                    batchId: result.batchId,
                    workerId: result.workerId,
                    reason: error instanceof Error ? error.message : 'Rejected',
                });
            }
        }
    }
    const byCandidate = new Map(accepted.map(row => [row.candidate, row.batchId]));
    const ranked = prioritizeOpportunities(accepted.map(row => row.candidate));
    const seenDomain = new Set<string>();
    const seenEmail = new Set<string>();
    const qualified: VettedCandidate[] = [];
    for (const candidate of ranked) {
        const email = emailOf(candidate);
        const batchId = byCandidate.get(candidate) ?? candidate.domain;
        if (seenDomain.has(candidate.domain) || seenEmail.has(email)) {
            duplicates.push({ batchId, domain: candidate.domain, email });
            continue;
        }
        seenDomain.add(candidate.domain);
        seenEmail.add(email);
        qualified.push(candidate);
    }
    return { screened, qualified, rejected, duplicates };
}

export function planCentralIngest(qualification: CentralQualification): CentralIngestPlan {
    return {
        writes: 'centralized',
        serialized: true,
        rpc: DISCOVERY_INGEST_RPC,
        screened: qualification.screened,
        rejected: qualification.rejected.length,
        duplicates: qualification.duplicates.length,
        rows: qualification.qualified.slice(0, DISCOVERY_INGEST_ROW_CAP),
    };
}
