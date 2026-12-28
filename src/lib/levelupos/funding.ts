export const FUNDING_TYPES = { grant: 'Grant', matching_grant: 'Matching R&D grant', convertible_note: 'Convertible note · not a grant', loan: 'Loan · not a grant', equity: 'Equity · not a grant', competition: 'Competition', technical_assistance: 'Technical assistance', tax_credit: 'Tax credit', other: 'Other funding' } as const;
export const FUNDING_CATEGORIES = { automation: 'Business & automation', hardware: 'Hardware & wearable R&D', nonprofit: 'Nonprofit', education: 'Education', other: 'Other' } as const;
export const REVIEW_STATES = ['new','saved','dismissed'] as const;
export type ReviewStatus = typeof REVIEW_STATES[number];
export type FundingOpportunity = {
    program_key: string; title: string; sponsor: string; category: keyof typeof FUNDING_CATEGORIES;
    funding_type: keyof typeof FUNDING_TYPES; availability: 'open'|'rolling'|'upcoming'|'unknown'|'closed';
    eligibility: 'verified'|'needs_verification'|'ineligible';
    award_description: string; deadline: string|null; source_url: string; checked_at: string;
    fit_score: number; reason: string; requirements: string; blockers: string; next_step: string; review_status: ReviewStatus;
};
export type FundingRun = { run_date: string; checked_at: string; status: 'complete'|'partial'|'unavailable'; reviewed: number; added: number; refreshed: number; rejected: number; unresolved: number; coverage: string };
export type FundingState = 'ready'|'verify'|'closed';
export type FundingPreview = { readyCount: number; verificationCount: number; loaded: number; total: number; latest: FundingRun|null; candidates: {title:string;fit_score:number;state:FundingState;funding_type:FundingOpportunity['funding_type']}[] };
const key = /^[a-z0-9][a-z0-9_-]{1,119}$/;
export const validProgramKey = (v:unknown):v is string => typeof v==='string' && key.test(v);
const record = (v:unknown):Record<string,unknown>|null => v !== null && typeof v==='object' && !Array.isArray(v) ? v as Record<string,unknown> : null;
const str = (v:unknown,max:number) => typeof v==='string' ? v.trim().slice(0,max) : '';
const integer = (v:unknown,max=Number.MAX_SAFE_INTEGER) => typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=max ? v:null;
export function validFundingURL(v:unknown):string|null {
    if(typeof v!=='string'||v.length>1500) return null;
    try { const u=new URL(v); return u.protocol==='https:'&&u.hostname.includes('.')&&!u.username&&!u.password ? u.href : null; } catch { return null; }
}
export function validDay(v:unknown):string|null {
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const t=new Date(v+'T12:00:00Z');return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===v?v:null;
}
export function easternDay(now:Date=new Date()):string {
    const bits=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
    return ['year','month','day'].map(k=>bits.find(b=>b.type===k)?.value??'').join('-');
}
export function parseFundingOpportunity(input:unknown):FundingOpportunity|null {
    const r=record(input);if(!r||!validProgramKey(r.program_key))return null;
    const title=str(r.title,200),sponsor=str(r.sponsor,180),source_url=validFundingURL(r.source_url),checked_at=str(r.checked_at,100),fit_score=integer(r.fit_score,100);
    const category=r.category as keyof typeof FUNDING_CATEGORIES, funding_type=r.funding_type as keyof typeof FUNDING_TYPES;
    const availability=r.availability as FundingOpportunity['availability'], eligibility=r.eligibility as FundingOpportunity['eligibility'],review_status=r.review_status as ReviewStatus;
    if(!title||!sponsor||!source_url||!Number.isFinite(Date.parse(checked_at))||fit_score===null||!Object.hasOwn(FUNDING_CATEGORIES,category)||!Object.hasOwn(FUNDING_TYPES,funding_type)||!['open','rolling','upcoming','unknown','closed'].includes(availability)||!['verified','needs_verification','ineligible'].includes(eligibility)||!REVIEW_STATES.includes(review_status))return null;
    const deadline=validDay(r.deadline);
    if(r.deadline!=null&&!deadline)return null;
    const blockers=str(r.blockers,1800);
    return {program_key:r.program_key,title,sponsor,category,funding_type,availability,eligibility:eligibility==='verified'&&blockers?'needs_verification':eligibility,award_description:str(r.award_description,500),deadline,source_url,checked_at,fit_score,reason:str(r.reason,1200),requirements:str(r.requirements,2000),blockers,next_step:str(r.next_step,1000),review_status};
}
export function parseFundingRun(input:unknown):FundingRun|null {
    const r=record(input);if(!r)return null;
    const run_date=validDay(r.run_date),checked_at=str(r.checked_at,100),status=r.status as FundingRun['status'];
    const counts=['reviewed','added','refreshed','rejected','unresolved'].map(k=>integer(r[k]));
    if(!run_date||!Number.isFinite(Date.parse(checked_at))||!['complete','partial','unavailable'].includes(status)||counts.some(v=>v===null))return null;
    const [reviewed,added,refreshed,rejected,unresolved]=counts as number[];
    if(added+refreshed+rejected>reviewed)return null;
    return {run_date,checked_at,status,reviewed,added,refreshed,rejected,unresolved,coverage:str(r.coverage,2400)};
}
export function fundingStale(row:FundingOpportunity,now=new Date()) {
    const age=now.getTime()-Date.parse(row.checked_at);
    return !Number.isFinite(age)||age>7*86400000||age< -300000;
}
export function fundingState(row:FundingOpportunity, now=new Date()):FundingState {
    if(row.availability==='closed'||row.eligibility==='ineligible'||(row.deadline!==null&&row.deadline<easternDay(now)))return 'closed';
    return row.eligibility==='verified'&&!row.blockers&&['open','rolling'].includes(row.availability)&&!fundingStale(row,now)?'ready':'verify';
}
export function fundingStateLabel(row:FundingOpportunity, now=new Date()) {
    const s=fundingState(row,now);
    if(s==='closed')return 'Closed or ineligible';
    if(s==='ready')return 'Ready to review';
    if(fundingStale(row,now))return 'Source needs recheck';
    return row.availability==='upcoming'?'Upcoming · verify eligibility':'Needs verification';
}
export function summarizeFunding(rows:FundingOpportunity[],latest:FundingRun|null,total:number,now=new Date()):FundingPreview {
    const active=rows.filter(r=>r.review_status!=='dismissed'&&fundingState(r,now)!=='closed');
    const ready=active.filter(r=>fundingState(r,now)==='ready');
    const verify=active.filter(r=>fundingState(r,now)==='verify');
    return {readyCount:ready.length,verificationCount:verify.length,loaded:rows.length,total,latest,candidates:[...ready,...verify].slice(0,3).map(r=>({title:r.title,fit_score:r.fit_score,state:fundingState(r,now),funding_type:r.funding_type}))};
}
