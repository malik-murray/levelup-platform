/** Read-only projection of the existing ChatGPT GS-13 OTW job watch.
 * The scheduled research task is the producer; the app never submits applications.
 */
export const CAREER_SOURCE = 'levelup_otw_v1';
type Plain = Record<string, unknown>;
const obj = (value: unknown): Plain => value && typeof value === 'object' && !Array.isArray(value) ? value as Plain : {};
const str = (value: unknown, limit = 500): string => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const integer = (value: unknown, max = 100000): number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null;
const control = (value: unknown): string => typeof value === 'string' && /^\d{7,12}$/.test(value) ? value : '';
const date = (value: unknown): string | null =>
    typeof value === 'string' && value.length <= 40 && Number.isFinite(Date.parse(value)) ? value : null;
export const usajobsLink = (value: string): string | null => control(value) ? 'https://www.usajobs.gov/job/' + value : null;

export type VerificationItem = { control: string; title: string; unresolved: string };
export type CareerDigest = {
    runDate: string; checkedAt: string | null; coverage: string; fullCoverage: boolean;
    reviewed: number | null; newMatches: number | null; unresolved: VerificationItem[];
    status: 'matches' | 'no_matches' | 'incomplete';
};
export type CareerOpportunity = {
    control: string; title: string; agency: string; announcement: string; series: string;
    ladder: string; location: string; deadline: string; score: number | null; stage: string;
    eligibility: string; competitiveness: string; recommendation: string; reason: string;
    blockers: string; packageStatus: string; hiringPath: string;
};
export function parseCareerDigest(value: unknown): CareerDigest | null {
    const row = obj(value);
    const items = obj(row.items);
    if (items.source !== CAREER_SOURCE || !date(row.run_date)) return null;
    const status = items.status;
    if (status !== 'matches' && status !== 'no_matches' && status !== 'incomplete') return null;
    const unresolved = (Array.isArray(items.unresolved) ? items.unresolved.slice(0, 40) : []).flatMap(value => {
        const item = obj(value);
        const id = control(item.control);
        const title = str(item.title, 180);
        const detail = str(item.unresolved, 600);
        return id && title && detail ? [{ control: id, title, unresolved: detail }] : [];
    });
    return { runDate: str(row.run_date, 10), checkedAt: date(items.checked_at), coverage: str(items.coverage, 2000),
        fullCoverage: items.full_coverage === true, reviewed: integer(items.reviewed_count),
        newMatches: integer(items.new_count), unresolved, status };
}
export function parseCareerOpportunity(value: unknown): CareerOpportunity | null {
    const row = obj(value);
    const job = obj(row.job), analysis = obj(row.analysis);
    const id = control(row.usajobs_id);
    const deadline = date(row.deadline);
    if (job.source !== CAREER_SOURCE || analysis.source !== CAREER_SOURCE || !id || !deadline ||
        job.verified !== true || !str(job.title) || !str(job.agency) ||
        !['2210', '0343', '2210/0343'].includes(str(job.series)) ||
        !['GS-13 → GS-14', 'GS-13 → GS-15'].includes(str(job.ladder))) return null;
    return { control: id, title: str(job.title, 180), agency: str(job.agency, 160),
        announcement: str(job.announcement, 150), series: str(job.series, 20), ladder: str(job.ladder, 30),
        location: str(job.location, 200), deadline, score: integer(row.score, 100), stage: str(row.status, 30),
        eligibility: str(analysis.eligibility, 80), competitiveness: str(analysis.competitiveness, 80),
        recommendation: str(analysis.recommendation, 80), reason: str(analysis.reason, 800),
        blockers: str(analysis.blockers, 800), packageStatus: str(analysis.package_status, 400),
        hiringPath: str(job.hiring_path, 300) };
}
export type CareerWatch = { latest: CareerDigest | null; jobs: CareerOpportunity[]; total: number };
