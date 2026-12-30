import {reconcileServices,summarizeUsage,appRecurring,combineRecurring} from './cost-overview';
import {serviceSpend,type CostTransaction} from './costs';
const tx=(name:string,amount:number):CostTransaction=>({id:name,date:'2026-12-01',name,person:null,amount,category_id:null,is_transfer:false,transfer_group_id:null,pending:false,removed_at:null,iso_currency_code:'USD',plaid_transaction_id:null});
test('one amount per provider, fallback to app ledger, invoice and recurring are separate',()=>{
 const result=reconcileServices(serviceSpend([tx('Vercel',-20),tx('Railway',-5)],[]),[
  {name:'Vercel',purpose:'Hosting',group:'technology',posted_usd:21,monthly_equivalent_usd:20,next_payment:null},
  {name:'Railway',purpose:'Host',group:'technology',posted_usd:null,monthly_equivalent_usd:null,next_payment:null},
  {name:'YouTube',purpose:'Video',group:'personal',posted_usd:10,monthly_equivalent_usd:10,next_payment:null}
 ],[{provider:'vercel',confirmed_usd:21,source_note:'Invoice'}]);
 expect(result.posted).toBe(36);expect(result.technology).toBe(26);expect(result.personal).toBe(10);
 expect(result.recurring).toBe(30);expect(result.rows.find(r=>r.key==='vercel')?.invoice).toBe(21);
 expect(result.rows.find(r=>r.key==='railway')?.source).toBe('App ledger');
});
test('no known charges is unknown, not zero',()=>{
 expect(reconcileServices(serviceSpend([],[]),null,[]).posted).toBeNull();
});
test('deliveries do not become free provider calls or tokens',()=>{
 const base={agent:'sales',day:'2026-12-30',input_tokens:null,output_tokens:null,estimated_usd:null};
 const r=summarizeUsage([{...base,model:'External report'},{...base,model:'unknown'},{...base,model:'gpt-4o-mini',input_tokens:4,output_tokens:5,estimated_usd:0.001}]);
 expect(r).toEqual({lastDay:'2026-12-30',external:1,calls:2,priced:1,unpriced:1,tokens:9,estimate:.001});
});

test('confirmed recurring items normalize annual amounts and never replace snapshot cash spending',()=>{
 const snapshot=[{name:'Vercel',purpose:'Hosting',group:'technology' as const,posted_usd:20,monthly_equivalent_usd:null,next_payment:null}];
 const app=appRecurring([{merchant_name:'Vercel',category_id:null,frequency:'yearly',expected_amount:120,next_expected_date:'2027-01-01'}],[],snapshot);
 expect(combineRecurring(snapshot,app)[0]).toMatchObject({posted_usd:20,monthly_equivalent_usd:10,next_payment:'2027-01-01'});
});
