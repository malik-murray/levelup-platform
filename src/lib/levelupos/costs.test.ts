import {parseCostSnapshot,serviceSpend, type CostTransaction} from './costs';
import {measure,workoutEvents} from './usage-server';

const row=(id:string,name:string,amount:number,overrides:Partial<CostTransaction>={}):CostTransaction=>({
 id,name,amount,date:'2026-12-29',person:null,category_id:null,is_transfer:false,transfer_group_id:null,pending:false,removed_at:null,iso_currency_code:'USD',plaid_transaction_id:null,...overrides,
});
test('counts posted outflows once, nets refunds, and separates ChatGPT from API',()=>{
 const report=serviceSpend([
  row('1','Railway',-5),row('2','ChatGPT OpenAI',-20),row('3','OpenAI',-10),row('4','Railway refund',2),
  row('5','Vercel',-20.6,{pending:true}),row('6','Railway',-50,{is_transfer:true}),
  row('7','Apple services',-12,{category_id:'sub'}),row('8','Apple Card payment',-75,{category_id:'card'}),
  row('1','Railway',-5),row('9','Railway',-5,{iso_currency_code:'EUR'}),
 ],[{id:'sub',name:'Subscriptions',type:'expense'},{id:'card',name:'Credit card payment',type:'expense'}]);
 expect(report.net).toBe(45);
 expect(report.technology).toBe(33);
 expect(report.subscriptions).toBe(12);
 expect(report.rows.find(r=>r.key==='railway')?.net).toBe(3);
 expect(report.rows.find(r=>r.key==='vercel')?.charges).toBe(0);
 expect(report.rows.find(r=>r.key==='chatgpt')?.net).toBe(20);
});
test('provider pricing distinguishes unpriced and priced calls',()=>{
 expect(measure('gpt-4o-2024-11-20',{usage:{input_tokens:1000,output_tokens:100},output:[]}).estimated_usd).toBe(.0035);
 expect(measure('gpt-4o-2024-05-13',{usage:{input_tokens:1000,output_tokens:100},output:[]}).estimated_usd).toBeNull();
 expect(measure('unknown',{usage:{input_tokens:1000,output_tokens:100},output:[]}).estimated_usd).toBeNull();
});
test('Railway phase keys become separate ledger agents',()=>{
 const time=Date.parse('2026-12-28T23:30:00Z')/1000;
 const events=workoutEvents('owner',['manager','workout'].map(agent=>({event_key:agent+':00000000-0000-4000-8000-000000000000',created_at:time,model:'gpt-4o-mini',input_tokens:100,output_tokens:50})));
 expect(events.map(e=>e.agent)).toEqual(['manager','workout']);
 expect(events.every(e=>e.user_id==='owner'&&e.estimated_usd!==null)).toBe(true);
});

test('snapshot rejects duplicates and untrusted invalid billing values',()=>{
 const valid={name:'Squarespace',purpose:'Domain',group:'technology',posted_usd:null,monthly_equivalent_usd:1.5,next_payment:null};
 expect(parseCostSnapshot([valid])?.[0].posted_usd).toBeNull();
 expect(parseCostSnapshot([valid,valid])).toBeNull();
 expect(parseCostSnapshot([{...valid,posted_usd:'20'}])).toBeNull();
 expect(parseCostSnapshot([{...valid,monthly_equivalent_usd:-1}])).toBeNull();
});

test('likely duplicate re-linked accounts require multiple exact matches and preserve same-account multiplicity',()=>{
 const accounts=[{id:'a',name:'Checking 1234',type:'checking',plaid_item_id:'one'},{id:'b',name:'Checking 1234',type:'checking',plaid_item_id:'two'}];
 const connections=[{id:'one',institution_id:'bank'},{id:'two',institution_id:'bank'}];
 const matched=['Vercel','n8n','Leonardo'].flatMap((name,i)=>['a','b'].map(acc=>row(acc+i,name,-(i+1),{account_id:acc,plaid_transaction_id:acc+i})));
 const sameAccount=row('a-repeat','Vercel',-1,{account_id:'a',plaid_transaction_id:'a-repeat'});
 const r=serviceSpend([...matched,sameAccount],[],accounts,connections);
 expect(r.net).toBe(7);expect(r.likelyDuplicateCount).toBe(3);expect(r.likelyDuplicateNet).toBe(6);
 expect(serviceSpend(matched.slice(0,4),[],accounts,connections).net).toBe(6);
 expect(serviceSpend(matched,[],accounts,[connections[0],{id:'two',institution_id:'other-bank'}]).net).toBe(12);
});
