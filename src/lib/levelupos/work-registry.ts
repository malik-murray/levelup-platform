export type WorkStatus='proposed'|'queued'|'working'|'testing'|'blocked'|'review'|'completed'|'cancelled';
export type WorkItem={id:string;title:string;agent:string;status:WorkStatus;priority:number;pr_number:number|null;next_action:string;depends_on:string[];updated_at:string};
export type WorkLease={work_id:string;resource:string;expires_at:string;heartbeat_at:string};
export const workStatusLabels:Record<WorkStatus,string>={proposed:'Proposed',queued:'Queued',working:'Working',testing:'Testing',blocked:'Blocked',review:'Review',completed:'Completed',cancelled:'Cancelled'};
export function leaseState(lease:WorkLease,now=Date.now()):'Reserved'|'Needs reconciliation'{
 const expires=Date.parse(lease.expires_at);
 return Number.isFinite(expires)&&expires>now?'Reserved':'Needs reconciliation';
}
export function summarizeWork(items:WorkItem[],leases:WorkLease[],now=Date.now()){
 return {inProgress:items.filter(x=>x.status==='working'||x.status==='testing').length,
 blocked:items.filter(x=>x.status==='blocked').length,
 needsReview:items.filter(x=>x.status==='review').length,
 awaitingReconciliation:leases.filter(x=>leaseState(x,now)==='Needs reconciliation').length,
 ordered:[...items].sort((a,b)=>a.priority-b.priority||Date.parse(b.updated_at)-Date.parse(a.updated_at))};
}
