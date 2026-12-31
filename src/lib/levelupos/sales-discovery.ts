// Subscription-backed discovery planner. No network, paid model, or outreach.
// Validators and the v2 rubric remain the qualification authority.
import { easternClock, opportunityDiscoveryKinds, sectors, type OpportunitySignalKind, type Sector } from './sales-research';

export const DISCOVERY_SCREEN_TARGET = { min: 300, max: 500 } as const;
export const DISCOVERY_QUALIFIED_TARGET = { min: 60, max: 100 } as const;
export const DISCOVERY_BATCH_SIZE = 20;
export const discoveryMarkets = [
    { id: 'dmv', label: 'Washington DC, Northern Virginia and Maryland' },
    { id: 'mid-atlantic', label: 'Pennsylvania, New Jersey, Delaware, New York and West Virginia' },
    { id: 'southeast', label: 'North Carolina, South Carolina, Georgia, Florida and Virginia outside the DMV' },
    { id: 'new-england', label: 'Massachusetts, Connecticut, Rhode Island, Maine, New Hampshire, Vermont and Ohio' },
    { id: 'midwest', label: 'Illinois, Michigan, Indiana, Wisconsin, Minnesota and Missouri' },
    { id: 'south-central', label: 'Texas, Tennessee, Alabama, Louisiana, Kentucky and Oklahoma' },
    { id: 'mountain-west', label: 'Colorado, Arizona, Utah, Nevada, New Mexico and Idaho' },
    { id: 'pacific', label: 'California, Washington, Oregon and Hawaii' },
] as const;
export type DiscoveryMarketId = typeof discoveryMarkets[number]['id'];
export const discoverySources = [
    'employer_careers', 'ats', 'directory', 'trade_association', 'official_workflow', 'company_news',
] as const satisfies ReadonlyArray<typeof opportunityDiscoveryKinds[number]>;
export type DiscoverySource = typeof discoverySources[number];

const queries: Record<Sector, Record<DiscoverySource, string>> = {
    Law: {
        employer_careers: 'site:.com "intake specialist" OR "client intake" OR receptionist careers law firm',
        ats: '"intake coordinator" OR "client services coordinator" (greenhouse OR lever OR workday OR bamboohr) "law"',
        directory: 'small consumer law firm directory family OR estate OR immigration',
        trade_association: 'state bar lawyer directory small firm consumer practice',
        official_workflow: '"schedule a consultation" OR "request a consultation" law firm intake',
        company_news: 'law firm opens new office OR expands practice intake',
    },
    HVAC: {
        employer_careers: 'HVAC "dispatcher" OR "customer service" OR scheduler careers',
        ats: 'HVAC dispatcher OR CSR (indeed OR greenhouse OR workday OR paylocity)',
        directory: 'HVAC contractor directory residential service',
        trade_association: 'ACCA OR PHCC member HVAC contractor',
        official_workflow: 'HVAC "schedule service" OR "request an estimate" OR "24/7 dispatch"',
        company_news: 'HVAC company opens location OR expands service area',
    },
    AEC: {
        employer_careers: 'architecture OR "civil engineering" OR construction "proposal coordinator" OR estimator careers',
        ats: 'estimator OR "proposal coordinator" (greenhouse OR lever OR workday) construction OR architect',
        directory: 'architecture firm OR civil engineering firm directory',
        trade_association: 'AIA OR ACEC member firm directory',
        official_workflow: '"request a proposal" OR "bid opportunities" architecture OR engineering OR contractor',
        company_news: 'architecture OR engineering OR construction firm expansion OR new office',
    },
};

export type DiscoveryBatch = {
    id: string;
    day: string;
    sector: Sector;
    market: DiscoveryMarketId;
    marketLabel: string;
    source: DiscoverySource;
    query: string;
    screenLimit: number;
};

export function planDiscoveryBatches(day: string, screenTarget: number = DISCOVERY_SCREEN_TARGET.min): DiscoveryBatch[] {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid discovery day');
    const target = Math.max(DISCOVERY_SCREEN_TARGET.min, Math.min(DISCOVERY_SCREEN_TARGET.max, screenTarget));
    const batches: DiscoveryBatch[] = [];
    const rotation = Math.floor(Date.parse(day + 'T00:00:00Z') / 86400000);
    const sectorOrder = sectors.map((_, i) => sectors[(rotation + i) % sectors.length]);
    const marketOrder = discoveryMarkets.map((_, i) => discoveryMarkets[(rotation + i) % discoveryMarkets.length]);
    const sourceOrder = discoverySources.map((_, i) => discoverySources[(rotation + i) % discoverySources.length]);
    let planned = 0;
    const seen = new Set<string>();
    const comboCount = sectorOrder.length * marketOrder.length * sourceOrder.length;
    // Advance industry, market and source together so one dimension cannot exhaust the budget.
    for (let n = 0; planned < target && seen.size < comboCount; n++) {
        const sector = sectorOrder[n % sectorOrder.length];
        const market = marketOrder[n % marketOrder.length];
        const source = sourceOrder[n % sourceOrder.length];
        const id = `${day}:${sector}:${market.id}:${source}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const screenLimit = Math.min(DISCOVERY_BATCH_SIZE, target - planned);
        batches.push({
            id, day, sector, market: market.id, marketLabel: market.label, source,
            query: `${queries[sector][source]} ${market.label}`,
            screenLimit,
        });
        planned += screenLimit;
    }
    return batches;
}

export type YieldRow = {
    sector?: string | null;
    source?: string | null;
    signals?: OpportunitySignalKind[] | string[] | null;
    screened?: boolean;
    qualified?: boolean;
    inserted?: boolean;
    duplicate?: boolean;
    rejectedReason?: string | null;
};

export type YieldBucket = {
    discovered: number;
    screened: number;
    qualified: number;
    inserted: number;
    duplicates: number;
    rejected: number;
};

const emptyBucket = (): YieldBucket => ({ discovered: 0, screened: 0, qualified: 0, inserted: 0, duplicates: 0, rejected: 0 });

function bump(map: Record<string, YieldBucket>, key: string, row: YieldRow) {
    const bucket = map[key] ?? emptyBucket();
    bucket.discovered += 1;
    if (row.screened) bucket.screened += 1;
    if (row.qualified) bucket.qualified += 1;
    if (row.inserted) bucket.inserted += 1;
    if (row.duplicate) bucket.duplicates += 1;
    if (row.rejectedReason) bucket.rejected += 1;
    map[key] = bucket;
}

export function measureDiscoveryYield(rows: YieldRow[]) {
    const byIndustry: Record<string, YieldBucket> = {};
    const bySource: Record<string, YieldBucket> = {};
    const bySignal: Record<string, YieldBucket> = {};
    const totals = emptyBucket();
    for (const row of rows) {
        totals.discovered += 1;
        if (row.screened) totals.screened += 1;
        if (row.qualified) totals.qualified += 1;
        if (row.inserted) totals.inserted += 1;
        if (row.duplicate) totals.duplicates += 1;
        if (row.rejectedReason) totals.rejected += 1;
        bump(byIndustry, row.sector || 'unknown', row);
        bump(bySource, row.source || 'unknown', row);
        for (const signal of row.signals?.length ? row.signals : ['none']) bump(bySignal, signal, row);
    }
    return { totals, byIndustry, bySource, bySignal };
}

export function discoveryPlanFor(now = new Date(), screenTarget = DISCOVERY_SCREEN_TARGET.min) {
    return planDiscoveryBatches(easternClock(now).date, screenTarget);
}
