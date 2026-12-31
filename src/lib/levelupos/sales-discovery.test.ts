/** @jest-environment node */
import {
    DISCOVERY_BATCH_SIZE, DISCOVERY_SCREEN_TARGET, discoveryMarkets, discoveryPlanFor,
    discoverySources, measureDiscoveryYield, planDiscoveryBatches,
} from './sales-discovery';
import { sectors } from './sales-research';

test('plans simultaneous industry, market and source batches without lowering volume targets', () => {
    const batches = planDiscoveryBatches('2026-12-31', 300);
    expect(batches.length).toBeGreaterThanOrEqual(Math.ceil(DISCOVERY_SCREEN_TARGET.min / DISCOVERY_BATCH_SIZE));
    expect(batches.reduce((n, b) => n + b.screenLimit, 0)).toBeGreaterThanOrEqual(300);
    expect([...new Set(batches.map(b => b.sector))].sort()).toEqual([...sectors].sort());
    expect(new Set(batches.map(b => b.market)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(batches.map(b => b.source)).size).toBeGreaterThanOrEqual(4);
    expect(batches.every(b => b.query.includes(b.marketLabel))).toBe(true);
    expect(discoverySources).toEqual(expect.arrayContaining(['employer_careers', 'ats']));
    expect(discoveryMarkets).toHaveLength(8);
});

test('rotates the first industry and market by Eastern day and rejects bad dates', () => {
    const a = planDiscoveryBatches('2026-12-31')[0];
    const b = planDiscoveryBatches('2027-01-01')[0];
    expect(a.sector + a.market + a.source).not.toBe(b.sector + b.market + b.source);
    expect(() => planDiscoveryBatches('12/31/2026')).toThrow(/Invalid discovery day/);
    expect(discoveryPlanFor(new Date('2026-12-31T18:00:00Z'))[0].day).toBe('2026-12-31');
});

test('tracks discovery, screening, qualification and insertion separately by industry, source and signal', () => {
    const yieldReport = measureDiscoveryYield([
        { sector: 'Law', source: 'employer_careers', signals: ['hiring'], screened: true, qualified: true, inserted: true },
        { sector: 'HVAC', source: 'directory', signals: ['manual_workflow'], screened: true, qualified: false, rejectedReason: 'no_public_email' },
        { sector: 'AEC', source: 'official_workflow', signals: ['growth', 'owner_workload'], screened: true, qualified: true, inserted: false, duplicate: true },
        { sector: 'Law', source: 'ats', screened: false },
    ]);
    expect(yieldReport.totals).toEqual({ discovered: 4, screened: 3, qualified: 2, inserted: 1, duplicates: 1, rejected: 1 });
    expect(yieldReport.byIndustry.Law.discovered).toBe(2);
    expect(yieldReport.bySource.directory.rejected).toBe(1);
    expect(yieldReport.bySignal.hiring.inserted).toBe(1);
    expect(yieldReport.bySignal.growth.duplicates).toBe(1);
});
