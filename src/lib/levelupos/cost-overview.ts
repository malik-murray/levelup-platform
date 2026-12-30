import { serviceSpend, services, type SnapshotService } from './costs';

type Ledger = ReturnType<typeof serviceSpend>;
export type Invoice = { provider:string; confirmed_usd:number|string; source_note:string };
export type CoverageRow = {
 key:string; name:string; purpose:string; group:'technology'|'personal'|'unclear';
 posted:number|null; monthly:number|null; next:string|null; invoice:number|null;
 source:'Finances'|'App ledger'|'Unverified'; latest:string|null;
};
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
export function serviceKey(name:string) {
 if (/chat\s?gpt/i.test(name)) return 'chatgpt';
 if (/\bapple\b/i.test(name)) return 'subscription:apple';
 return services.find(s=>s.pattern.test(name))?.key ?? 'subscription:'+norm(name);
}
// Never add overlapping bank sources or invoice/estimate values. A newer ledger charge
// can be reviewed separately; a Finances snapshot is the preferred matched-source amount.
export function reconcileServices(ledger:Ledger, snapshot:SnapshotService[]|null, invoices:Invoice[]) {
 const map=new Map<string,CoverageRow>();
 for(const r of ledger.rows) {
  const key=r.key.startsWith('subscription:')?serviceKey(r.name):r.key;
  map.set(key,{key,name:r.name,purpose:r.purpose,group:r.group==='technology'?'technology':'unclear',
   posted:r.charges||r.refunds?r.net:null,monthly:null,next:null,invoice:null,
   source:r.charges||r.refunds?'App ledger':'Unverified',latest:r.latestDate});
 }
 for(const r of snapshot??[]) {
  const key=serviceKey(r.name);const old=map.get(key);
  map.set(key,{key,name:old?.name??r.name,purpose:r.purpose,group:r.group,
   posted:r.posted_usd??old?.posted??null,monthly:r.monthly_equivalent_usd,next:r.next_payment,
   invoice:null,source:r.posted_usd!==null?'Finances':old?.source??'Unverified',latest:old?.latest??null});
 }
 for(const r of invoices) {
  const key=r.provider; const old=map.get(key);
  const amount=Number(r.confirmed_usd);
  if (!Number.isFinite(amount)||amount<0) continue;
  map.set(key,{key,name:old?.name??key,purpose:old?.purpose??'Provider invoice',group:old?.group??'technology',
   posted:old?.posted??null,monthly:old?.monthly??null,next:old?.next??null,invoice:amount,
   source:old?.source??'Unverified',latest:old?.latest??null});
 }
 const rows=[...map.values()];
 const observed=rows.filter(r=>r.posted!==null);
 const monthly=rows.filter(r=>r.monthly!==null);
 const sum=(items:CoverageRow[])=>items.length?items.reduce((n,r)=>n+(r.posted??0),0):null;
 return {rows,posted:sum(observed),technology:sum(observed.filter(r=>r.group==='technology')),
  personal:sum(observed.filter(r=>r.group!=='technology')),recurring:monthly.length?monthly.reduce((n,r)=>n+(r.monthly??0),0):null,
  matched:observed.length,invoiceCount:rows.filter(r=>r.invoice!==null).length,unknown:rows.filter(r=>r.posted===null&&r.invoice===null).length};
}
export type UsageRow={agent:string;day:string;model:string;input_tokens:number|null;output_tokens:number|null;estimated_usd:number|string|null};
export function summarizeUsage(rows:UsageRow[]) {
 const external=rows.filter(r=>r.model.startsWith('External '));
 const calls=rows.filter(r=>!r.model.startsWith('External '));
 const priced=calls.filter(r=>r.estimated_usd!==null);
 const known=calls.filter(r=>r.input_tokens!==null&&r.output_tokens!==null);
 return {lastDay:rows.reduce<string|null>((latest,r)=>!latest||r.day>latest?r.day:latest,null),
  external:external.length,calls:calls.length,priced:priced.length,unpriced:calls.length-priced.length,
  tokens:known.length?known.reduce((n,r)=>n+(r.input_tokens??0)+(r.output_tokens??0),0):null,
  estimate:priced.length?priced.reduce((n,r)=>n+Number(r.estimated_usd),0):null};
}

export type RecurringRow={merchant_name:string;category_id:string|null;frequency:string;expected_amount:number|string|null;next_expected_date:string|null};
export function appRecurring(rows:RecurringRow[],categories:{id:string;name:string|null}[],existing:SnapshotService[]|null):SnapshotService[] {
 const found=new Map<string,SnapshotService>();
 const keys=new Set((existing??[]).filter(r=>r.monthly_equivalent_usd!==null).map(r=>serviceKey(r.name)));
 const rate:Record<string,number>={weekly:52/12,biweekly:26/12,monthly:1,quarterly:1/3,yearly:1/12};
 for(const r of rows) {
  const key=serviceKey(r.merchant_name),service=services.find(s=>s.key===key);
  if(keys.has(key)||(!service&&!/subscription|membership|streaming/i.test(categories.find(c=>c.id===r.category_id)?.name??'')))continue;
  const amount=Number(r.expected_amount),factor=rate[r.frequency];
  if(r.expected_amount===null||!Number.isFinite(amount)||amount<0||!factor)continue;
  const old=found.get(key);
  // Same merchant can be duplicated after linking bank accounts; prefer a single largest estimate.
  if(old&&old.monthly_equivalent_usd!==null&&old.monthly_equivalent_usd>=amount*factor)continue;
  found.set(key,{name:service?.name??r.merchant_name,purpose:service?.purpose??'Confirmed app subscription',
    group:service?'technology':'unclear',posted_usd:null,monthly_equivalent_usd:amount*factor,next_payment:r.next_expected_date});
 }
 return [...found.values()];
}
export function combineRecurring(snapshot:SnapshotService[]|null, app:SnapshotService[]) {
 // Merge estimates into existing rows without discarding verified posted amounts.
 const map=new Map((snapshot??[]).map(r=>[serviceKey(r.name),r]));
 for(const r of app){const key=serviceKey(r.name),old=map.get(key);map.set(key,old?{...old,monthly_equivalent_usd:old.monthly_equivalent_usd??r.monthly_equivalent_usd,next_payment:old.next_payment??r.next_payment}:r);}
 return [...map.values()];
}
