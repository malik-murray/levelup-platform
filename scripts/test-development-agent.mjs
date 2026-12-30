import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvalPatch,isWorkerStale,qaEvidence } from '../src/lib/levelupos/development-agent.ts';
const now='2026-12-29T21:00:00Z',sha='a'.repeat(40);
const row={status:'proposed',revision:1,evidence:'Reproducible error',acceptance:'Relevant tests pass',head_sha:null,approved_revision:null,approved_at:null,tests_passed:false,validation_summary:'',pr_number:null};
test('build approval only after inspection and at exact revision',()=>{
 assert.equal(approvalPatch(row,'approve',1,'','',now).status,'approved');
 assert.equal(approvalPatch(row,'approve',2,'','',now),null);
 assert.equal(approvalPatch({...row,status:'requested'},'approve',1,'','',now),null);
 assert.equal(approvalPatch({...row,evidence:''},'approve',1,'','',now),null);
});
test('merge needs distinct review approval, successful tests, current head SHA and build approval',()=>{
 const review={...row,status:'review',pr_number:42,head_sha:sha,tests_passed:true,approved_revision:1,approved_at:now,validation_summary:'QA v2 preview sha='+sha+' run=123 navigation=54/54 design=30/30\nUnit checks passed'};
 assert.equal(approvalPatch(review,'merge',1,sha,'',now).approved_sha,sha);
 for(const r of [{...review,tests_passed:false},{...review,approved_revision:2},{...review,approved_at:null},{...review,status:'working'},{...review,validation_summary:''},{...review,validation_summary:'Unit checks passed'},{...review,validation_summary:review.validation_summary.replace(sha,'b'.repeat(40))},{...review,validation_summary:review.validation_summary.replace('54/54','53/54')}])
   assert.equal(approvalPatch(r,'merge',1,sha,'',now),null);
 assert.equal(approvalPatch(review,'merge',1,'b'.repeat(40),'',now),null);
});
test('reply invalidates all previous approvals and requires fresh inspection',()=>{
 const patch=approvalPatch({...row,status:'needs_input'},'reply',1,'','Clarification',now);
 assert.equal(patch.status,'requested');assert.equal(patch.revision,2);assert.equal(patch.approved_at,null);assert.equal(patch.approved_sha,null);assert.equal(patch.tests_passed,false);
});
test('decline prevents further authorization; cannot decline in-flight or completed work',()=>{
 assert.equal(approvalPatch(row,'decline',1,'','',now).status,'declined');
 for(const status of ['working','completed','merge_approved','declined'])
   assert.equal(approvalPatch({...row,status},'decline',1,'','',now),null);
});
test('worker heartbeat distinguishes enabled from actually running',()=>{
 assert.equal(isWorkerStale(null),true);assert.equal(isWorkerStale('invalid'),true);
 assert.equal(isWorkerStale(now,Date.parse(now)+60*60*1000),false);
 assert.equal(isWorkerStale(now,Date.parse(now)+3*60*60*1000),true);
});


test('QA link is bound to the tested head and a numeric workflow run',()=>{
 const evidence={head_sha:sha,validation_summary:'QA v2 preview sha='+sha+' run=123 navigation=54/54 design=30/30'};
 assert.equal(qaEvidence(evidence).url,'https://github.com/malik-murray/levelup-platform/actions/runs/123');
 assert.equal(qaEvidence({...evidence,validation_summary:evidence.validation_summary.replace('123','https://evil.test')}),null);
});
