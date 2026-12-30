export const services = [
  {key:'openai', name:'OpenAI / GPT API', purpose:'Model usage and API billing', pattern:/open\s?ai/i},
  {key:'chatgpt', name:'ChatGPT', purpose:'ChatGPT subscription', pattern:/chat\s?gpt/i},
  {key:'railway',name:'Railway',purpose:'Agent backend hosting',pattern:/\brailway\b/i},
  {key:'vercel',name:'Vercel',purpose:'Web hosting and deployments',pattern:/\bvercel\b/i},
  {key:'supabase',name:'Supabase',purpose:'Database and authentication',pattern:/\bsupabase\b/i},
  {key:'squarespace',name:'Squarespace',purpose:'Domain / website billing',pattern:/\bsquarespace\b/i},
  {key:'n8n',name:'n8n',purpose:'Workflow automation',pattern:/\bn8n\b/i},
  {key:'github',name:'GitHub',purpose:'Source control and development',pattern:/\bgithub\b/i},
  {key:'google',name:'Google Workspace',purpose:'Business email and productivity',pattern:/google\s+workspace/i},
  {key:'leonardo',name:'Leonardo AI',purpose:'Creative AI subscription',pattern:/leonardo/i},
  {key:'postforme',name:'Post for Me',purpose:'Social publishing service',pattern:/post\s*for\s*me/i},
] as const;
type Category={id:string; name:string|null; type:string|null};
export type CostTransaction={id:string; date:string;name:string|null;person:string|null;amount:number|string;category_id:string|null;is_transfer:boolean|null;transfer_group_id:string|null;pending:boolean|null;removed_at:string|null;iso_currency_code:string|null;plaid_transaction_id:string|null};
type ServiceSpend={key:string;name:string;purpose:string;group:'technology'|'subscription';net:number;charges:number;refunds:number;latestDate:string|null;latestAmount:number|null};
export const usd=(value:number)=>value.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:9});
export function serviceSpend(transactions:CostTransaction[], categories:Category[]) {
  const result=new Map<string,ServiceSpend>();
  for(const service of services) result.set(service.key,{key:service.key,name:service.name,purpose:service.purpose,group:'technology',net:0,charges:0,refunds:0,latestDate:null,latestAmount:null});
  const categoryMap=new Map(categories.map(c=>[c.id,c]));
  const known=new Set<string>();
  for(const t of transactions) {
    const identity=t.plaid_transaction_id || t.id;
    if (known.has(identity) || t.pending || t.removed_at || t.is_transfer || t.transfer_group_id || (t.iso_currency_code && t.iso_currency_code!=='USD')) continue;
    known.add(identity);
    const category=categoryMap.get(t.category_id??'');
    if (/transfer|repayment|credit.card.payment|investment/i.test(category?.name??'') || category?.type==='transfer') continue;
    const amount=Number(t.amount);
    if (!Number.isFinite(amount)||!amount) continue;
    const merchant=(t.name||t.person||'').trim();
    // Prefer explicit ChatGPT description over OpenAI for ambiguous merchant labels.
    const service=services.find(s=>s.key==='chatgpt'&&s.pattern.test(merchant))||services.find(s=>s.pattern.test(merchant));
    const subscription=/subscription|membership|streaming/i.test(category?.name??'');
    if(!service && !subscription) continue;
    // Do not subtract unrelated positive inflows: only a known vendor or a clearly labeled subscription category.
    if(amount>0 && category?.type==='income' && !/refund|reversal/i.test(merchant)) continue;
    const key=service?.key||'subscription:'+merchant.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    if(!result.has(key)) result.set(key,{key,name:merchant||'Unidentified subscription',purpose:'Subscription • verify personal/business use',group:'subscription',net:0,charges:0,refunds:0,latestDate:null,latestAmount:null});
    const item=result.get(key)!;
    item.net-=amount;
    if(amount<0) {
      item.charges++;
      if(!item.latestDate||t.date>item.latestDate){item.latestDate=t.date;item.latestAmount=-amount;}
    } else item.refunds++;
  }
  const rows=Array.from(result.values());
  return {rows,net:rows.reduce((n,r)=>n+r.net,0),technology:rows.filter(r=>r.group==='technology').reduce((n,r)=>n+r.net,0),subscriptions:rows.filter(r=>r.group==='subscription').reduce((n,r)=>n+r.net,0)};
}

export type SnapshotService = {name:string;purpose:string;group:'technology'|'personal'|'unclear';posted_usd:number|null;monthly_equivalent_usd:number|null;next_payment:string|null};
export function parseCostSnapshot(input:unknown):SnapshotService[]|null {
 if(!Array.isArray(input)||input.length>100)return null;
 const names=new Set<string>();
 for(const row of input) {
  if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>160||typeof row.purpose!=='string'||row.purpose.length>240||!['technology','personal','unclear'].includes(row.group)||names.has(row.name.toLowerCase()))return null;
  for(const value of [row.posted_usd,row.monthly_equivalent_usd]) if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)))return null;
  if(row.monthly_equivalent_usd!==null&&row.monthly_equivalent_usd<0)return null;
  if(row.next_payment!==null&&(typeof row.next_payment!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.next_payment)))return null;
  names.add(row.name.toLowerCase());
 }
 return input as SnapshotService[];
}
