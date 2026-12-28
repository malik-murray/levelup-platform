export const CONTRACT_JURISDICTIONS={federal:'Federal',state:'State',local:'Local',district:'District of Columbia',other_public:'Other public'} as const;
export const CONTRACT_CATEGORIES={automation:'Workflow automation',software:'Software & integrations',data:'Data & reporting',engineering:'Engineering technology',other:'Other'} as const;
export const NOTICE_TYPES={rfp:'RFP',rfq:'RFQ',ifb:'IFB',solicitation:'Solicitation',rfi:'RFI · market research',sources_sought:'Sources sought · market research',presolicitation:'Presolicitation',subcontract:'Subcontract lead',other:'Other notice'} as const;
export const REVIEW_STATES=['new','saved','dismissed'] as const;
export type ReviewStatus=typeof REVIEW_STATES[number];
export type ContractOpportunity={contract_key:string;notice_id:string;title:string;buyer:string;jurisdiction:keyof typeof CONTRACT_JURISDICTIONS;category:keyof typeof CONTRACT_CATEGORIES;notice_type:keyof typeof NOTICE_TYPES;availability:'open'|'upcoming'|'unknown'|'closed';source_status:'listing_checked'|'documents_checked';eligibility:'needs_verification'|'verified'|'ineligible';published_value:string;deadline:string|null;deadline_details:string;source_url:string;checked_at:string;fit_score:number;reason:string;requirements:string;blockers:string;next_step:string;review_status:ReviewStatus};
export type ContractRun={run_date:string;checked_at:string;status:'complete'|'partial'|'unavailable';reviewed:number;added:number;refreshed:number;rejected:number;unresolved:number;coverage:string};
export type ContractState='verify'|'research'|'closed';
export type ContractPreview={reviewCount:number;researchCount:number;loaded:number;total:number;latest:ContractRun|null;candidates:{title:string;fit_score:number;state:ContractState;notice_type:ContractOpportunity['notice_type']}[]};
const key=/^[a-z0-9][a-z0-9_-]{1,119}$/;
export const validContractKey=(v:unknown):v is string=>typeof v==='string'&&key.test(v);
const record=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;
const str=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const integer=(v:unknown,max=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=max?v:null;
export function validSourceURL(v:unknown):string|null {
 if(typeof v!=='string'||v.length>1500)return null;
 try {const u=new URL(v);return u.protocol==='https:'&&u.hostname.includes('.')&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function day(v:unknown):string|null {
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
 const t=new Date(v+'T12:00:00Z');return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===v?v:null;
}
function easternDay(now:Date){const bits=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);return ['year','month','day'].map(k=>bits.find(b=>b.type===k)?.value??'').join('-');}
export function parseContractOpportunity(input:unknown):ContractOpportunity|null{
 const r=record(input);if(!r||!validContractKey(r.contract_key))return null;
 const title=str(r.title,250),buyer=str(r.buyer,200),notice_id=str(r.notice_id,180),source_url=validSourceURL(r.source_url),checked_at=str(r.checked_at,100),fit_score=integer(r.fit_score,100);
 const jurisdiction=r.jurisdiction as ContractOpportunity['jurisdiction'],category=r.category as ContractOpportunity['category'],notice_type=r.notice_type as ContractOpportunity['notice_type'],availability=r.availability as ContractOpportunity['availability'],source_status=r.source_status as ContractOpportunity['source_status'],eligibility=r.eligibility as ContractOpportunity['eligibility'],review_status=r.review_status as ReviewStatus;
 const deadline=day(r.deadline),deadline_details=str(r.deadline_details,300),published_value=str(r.published_value,500),reason=str(r.reason,1200),requirements=str(r.requirements,2000),blockers=str(r.blockers,1800),next_step=str(r.next_step,1000);
 if(!title||!buyer||!notice_id||!source_url||!Number.isFinite(Date.parse(checked_at))||fit_score===null||!Object.hasOwn(CONTRACT_JURISDICTIONS,jurisdiction)||!Object.hasOwn(CONTRACT_CATEGORIES,category)||!Object.hasOwn(NOTICE_TYPES,notice_type)||!['open','upcoming','unknown','closed'].includes(availability)||!['listing_checked','documents_checked'].includes(source_status)||!['needs_verification','verified','ineligible'].includes(eligibility)||!REVIEW_STATES.includes(review_status)||(r.deadline!=null&&!deadline)||!deadline_details||!published_value||!reason||!requirements||!blockers||!next_step)return null;
 return {contract_key:r.contract_key,notice_id,title,buyer,jurisdiction,category,notice_type,availability,source_status,eligibility:source_status==='listing_checked'&&eligibility==='verified'?'needs_verification':eligibility,published_value,deadline,deadline_details,source_url,checked_at,fit_score,reason,requirements,blockers,next_step,review_status};
}
export function parseContractRun(input:unknown):ContractRun|null{
 const r=record(input);if(!r)return null;
 const run_date=day(r.run_date),checked_at=str(r.checked_at,100),status=r.status as ContractRun['status'],coverage=str(r.coverage,2400),counts=['reviewed','added','refreshed','rejected','unresolved'].map(k=>integer(r[k]));
 if(!run_date||!Number.isFinite(Date.parse(checked_at))||!['complete','partial','unavailable'].includes(status)||!coverage||counts.some(v=>v===null))return null;
 const [reviewed,added,refreshed,rejected,unresolved]=counts as number[];
 if(added+refreshed+rejected>reviewed||unresolved>reviewed)return null;
 return {run_date,checked_at,status,reviewed,added,refreshed,rejected,unresolved,coverage};
}
export function contractStale(row:ContractOpportunity,now=new Date()){const age=now.getTime()-Date.parse(row.checked_at);return !Number.isFinite(age)||age>3*86400000||age< -300000;}
export function contractState(row:ContractOpportunity,now=new Date()):ContractState{
 if(row.availability==='closed'||row.eligibility==='ineligible'||(row.deadline!==null&&row.deadline<easternDay(now)))return 'closed';
 if(row.jurisdiction==='federal'||['rfi','sources_sought','presolicitation'].includes(row.notice_type))return 'research';
 return 'verify'; // All bids require independent ethics and eligibility review.
}
export function contractStateLabel(row:ContractOpportunity,now=new Date()){
 const state=contractState(row,now);
 if(state==='closed')return 'Closed or ineligible';
 if(row.jurisdiction==='federal')return 'Federal · research only';
 if(state==='research')return 'Market intelligence only';
 if(contractStale(row,now))return 'Source needs recheck';
 return 'Needs eligibility & ethics review';
}
export function summarizeContracts(rows:ContractOpportunity[],latest:ContractRun|null,total:number,now=new Date()):ContractPreview{
 const active=rows.filter(r=>r.review_status!=='dismissed'&&contractState(r,now)!=='closed');
 const review=active.filter(r=>contractState(r,now)==='verify'),research=active.filter(r=>contractState(r,now)==='research');
 const sort=(a:ContractOpportunity,b:ContractOpportunity)=>b.fit_score-a.fit_score||a.contract_key.localeCompare(b.contract_key);
 return {reviewCount:review.length,researchCount:research.length,loaded:rows.length,total,latest,candidates:[...review.sort(sort),...research.sort(sort)].slice(0,3).map(r=>({title:r.title,fit_score:r.fit_score,state:contractState(r,now),notice_type:r.notice_type}))};
}
