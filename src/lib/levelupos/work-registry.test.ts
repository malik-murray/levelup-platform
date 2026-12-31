import {leaseState,summarizeWork,type WorkItem,type WorkLease} from './work-registry';
const now=Date.parse('2026-12-30T12:00:00Z');
const item=(status:WorkItem['status'],priority:number):WorkItem=>({id:status,title:status,agent:'development',status,priority,pr_number:null,next_action:'',depends_on:[],updated_at:'2026-12-30T10:00:00Z'});
const lease=(expires_at:string):WorkLease=>({work_id:'working',resource:'subsystem:sales',expires_at,heartbeat_at:'2026-12-30T11:00:00Z'});
test('expired, exact boundary and malformed leases require reconciliation',()=>{
 expect(leaseState(lease('2026-12-30T12:00:01Z'),now)).toBe('Reserved');
 expect(leaseState(lease('2026-12-30T12:00:00Z'),now)).toBe('Needs reconciliation');
 expect(leaseState(lease('invalid'),now)).toBe('Needs reconciliation');
});
test('summary preserves priority and separates blocked work from stale leases',()=>{
 const items=[item('review',2),item('blocked',0),item('working',1),item('testing',1)];
 const s=summarizeWork(items,[lease('2026-12-30T11:59:00Z')],now);
 expect(s.inProgress).toBe(2);expect(s.blocked).toBe(1);expect(s.needsReview).toBe(1);
 expect(s.awaitingReconciliation).toBe(1);expect(s.ordered[0].status).toBe('blocked');expect(items[0].status).toBe('review');
});
