// Isolated PostgreSQL-compatible fixture. Run with PGLITE_MODULE pointing to
// the installed @electric-sql/pglite module (never against production).
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const db=new PGlite();
const user='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002';
const device='00000000-0000-4000-8000-000000000003';
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated,service_role;
insert into auth.users values('${user}'),('${other}');
create table public.levelupos_agent_usage(user_id uuid references auth.users,id_dummy text,
 agent text not null check(agent in ('chief','sales','career','finance','funding','contracting','markets','workout')),
 event_key text not null,day date not null,model text not null,input_tokens bigint,output_tokens bigint,search_calls integer,estimated_usd numeric,primary key(user_id,agent,event_key));
grant all on public.levelupos_agent_usage to service_role;
create table public.agent_push_devices(id uuid primary key,user_id uuid);
create table public.agent_push_queue(device_id uuid,event_id text,scope text, primary key(device_id,event_id));
grant all on public.agent_push_devices,public.agent_push_queue to service_role;
create function public.levelupos_collect_deliveries() returns void language sql as $$ select $$;
create table public.transactions(id uuid primary key,user_id uuid,name text,person text,date date,created_at timestamptz,amount numeric,is_transfer boolean,transfer_group_id uuid,pending boolean,removed_at timestamptz,iso_currency_code text);
grant all on public.transactions to service_role;
insert into public.agent_push_devices values('${device}','${user}');
insert into public.levelupos_agent_usage(user_id,agent,event_key,day,model,input_tokens,output_tokens,estimated_usd)
 values('${user}','workout','manager:old',(now() at time zone 'America/New_York')::date,'gpt-6-luna',100,20,.00002);
`);
const migration=await readFile(new URL('../supabase/migrations/20261230023431_levelupos_cost_usage_alerts.sql',import.meta.url),'utf8');
await db.exec(migration);
assert.equal((await db.query("select agent from levelupos_agent_usage")).rows[0].agent,'manager');
await db.exec(`set role service_role;
 insert into levelupos_cost_settings(user_id) values('${user}'),('${other}');
 insert into levelupos_agent_usage(user_id,agent,event_key,day,model,input_tokens,output_tokens,estimated_usd) values
 ('${user}','workout','workout:new',(now() at time zone 'America/New_York')::date,'gpt-6-luna',100,20,.00005),
 ('${user}','workout','workout:new2',(now() at time zone 'America/New_York')::date,'gpt-6-luna',100,20,.00004),
 ('${user}','finance','unknown',(now() at time zone 'America/New_York')::date,'unpriced',null,null,null),
 ('${user}','sales','report:today',(now() at time zone 'America/New_York')::date,'External report',null,null,null),
 ('${other}','manager','manager:new',(now() at time zone 'America/New_York')::date,'gpt-6-luna',100,20,.00005);
 insert into transactions values
 ('00000000-0000-4000-8000-000000000004','${user}','Railway',null,(now() at time zone 'America/New_York')::date,now(),-5,false,null,false,null,'USD'),
 ('00000000-0000-4000-8000-000000000005','${user}','Vercel',null,(now() at time zone 'America/New_York')::date,now(),-20,false,null,true,null,'USD');
 select levelupos_cost_check_charges(); select levelupos_cost_check_charges();
 reset role;`);
assert.deepEqual((await db.query(`select kind,count(*)::int n from levelupos_cost_events where user_id='${user}' group by kind order by kind`)).rows,[{kind:'payment',n:1},{kind:'unexpected',n:1},{kind:'unmetered',n:1}]);
assert.equal((await db.query("select count(*)::int n from agent_push_queue where scope='cost'")).rows[0].n,3);
// Deterministically test both local time branches without altering machine or production time.
for(const [clock,expected] of [['2026-12-30 01:59:00+00',0],['2026-12-30 02:00:00+00',2],['2026-12-30 02:01:00+00',0],['2026-07-01 00:59:00+00',0],['2026-07-01 01:00:00+00',2]]) {
 const body=migration.slice(migration.indexOf('create function public.levelupos_cost_daily()'),migration.indexOf('revoke all on function public.levelupos_cost_daily()'));
 await db.exec(body.replace('create function','create or replace function').replace("now() at time zone 'America/New_York'",`timestamptz '${clock}' at time zone 'America/New_York'`));
 const res=await db.query('select levelupos_cost_daily() as n');
 assert.equal(res.rows[0].n,expected);
}
await db.exec(`set role authenticated; set request.jwt.claim.sub='${user}'`);
const own=(await db.query('select user_id from public.levelupos_cost_events')).rows;
assert(own.length>0&&own.every(r=>r.user_id===user));
await assert.rejects(()=>db.exec(`insert into public.levelupos_cost_settings(user_id) values('${other}') on conflict(user_id) do update set block_paid=true`));
await assert.rejects(()=>db.query('select levelupos_cost_daily()'));
await db.close();
console.log('SQL: migration, manager backfill, cost dedupe, unpriced alert, bank payment, pending exclusion, queue, 9 PM schedule, owner RLS and RPC permissions passed');
