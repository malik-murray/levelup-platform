export const STATUSES = ['requested','proposed','approved','working','needs_input','review','merge_approved','completed','declined','blocked'] as const;
export type DevStatus = typeof STATUSES[number];
export type DevelopmentTask = {
  id:string; title:string; description:string; evidence:string; acceptance:string;
  severity:'critical'|'high'|'medium'|'low'; status:DevStatus; revision:number;
  approved_revision:number|null; approved_at:string|null; question:string; user_response:string;
  pr_number:number|null; head_sha:string|null; tests_passed:boolean; validation_summary:string;
  approved_sha:string|null; merge_approved_at:string|null; created_at:string; updated_at:string;
};
export const LABELS:Record<DevStatus,string> = {
  requested:'Needs inspection', proposed:'Needs build approval', approved:'Approved to build',
  working:'Building & testing', needs_input:'Question for you', review:'Needs merge approval',
  merge_approved:'Approved to merge', completed:'Completed', declined:'Declined', blocked:'Blocked',
};
export const DEV_SETTINGS='levelupos_development_settings';
export const DEV_TASKS='levelupos_development_tasks';
export const OWNER_FIELDS='enabled,last_checked_at,last_summary,updated_at';
export const TASK_FIELDS='id,title,description,evidence,acceptance,severity,status,revision,approved_revision,approved_at,question,user_response,pr_number,head_sha,tests_passed,validation_summary,approved_sha,merge_approved_at,created_at,updated_at';
export const VALID_UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SHA=/^[a-f0-9]{40}$/;
// The worker must independently verify the GitHub run and artifact at review
// and merge time. This gate rejects absent or stale evidence even in the UI.
export function qaEvidence(task:Pick<DevelopmentTask,'head_sha'|'validation_summary'>) {
  const firstLine=task.validation_summary.split('\n',1)[0];
  const match=/^QA v2 preview sha=([a-f0-9]{40}) run=([1-9][0-9]{0,19}) navigation=54\/54 design=30\/30$/.exec(firstLine);
  if(!match || match[1]!==task.head_sha) return null;
  return {sha:match[1],runId:match[2],url:'https://github.com/malik-murray/levelup-platform/actions/runs/'+match[2]};
}
export function approvalPatch(task:DevelopmentTask, action:string, revision:number, headSha:string, response:string, now:string):Record<string,unknown>|null {
  if(task.revision!==revision) return null;
  if(action==='approve' && task.status==='proposed' && task.evidence.trim() && task.acceptance.trim())
    return {status:'approved',approved_revision:revision,approved_at:now,updated_at:now};
  if(action==='merge' && task.status==='review' && task.tests_passed && task.pr_number && task.head_sha &&
    SHA.test(task.head_sha) && headSha===task.head_sha && task.approved_revision===revision && task.approved_at &&
    qaEvidence(task))
    return {status:'merge_approved',approved_sha:headSha,merge_approved_at:now,updated_at:now};
  if(action==='decline' && (['requested','proposed','approved','review','needs_input','blocked'] as DevStatus[]).includes(task.status))
    return {status:'declined',updated_at:now};
  if(action==='reply' && task.status==='needs_input' && response.trim() && response.length<=4000)
    return {status:'requested',revision:revision+1,user_response:response.trim(),question:'',approved_revision:null,
      approved_at:null,approved_sha:null,merge_approved_at:null,pr_number:null,head_sha:null,tests_passed:false,
      validation_summary:'',updated_at:now};
  return null;
}
export function isWorkerStale(last:string|null,now=Date.now()) {
  return last===null || !Number.isFinite(Date.parse(last)) || now-Date.parse(last)>2*60*60*1000;
}

