import type { MarketPreview } from './market-agent';
import type { ContractPreview } from './contracts';
import type { FundingPreview } from './funding';
import type { FinancePreview } from './finance-agent';
import type { CareerWatch } from './career-watch';

export type SalesPreview = {
    newCount: number;
    latest: { run_date: string; mode: string; status: string; inserted_count: number; target_count: number; candidate_count: number } | null;
    leads: { title: string; fit: string; rank: number }[];
};
export type DashboardPreview = { sales: SalesPreview | null; career: CareerWatch | null; finance: FinancePreview | null; financeUnavailable: boolean; funding: FundingPreview | null; contracts: ContractPreview | null; markets: MarketPreview | null };
