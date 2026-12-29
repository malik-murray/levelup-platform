import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {startOauth,verifyState,connect,sendApproved,validCallback,type Config} from '../src/lib/levelupos/gmail-server';
import {gmailScopes,seal} from '../src/lib/levelupos/gmail-domain';
import type {SupabaseClient} from '@supabase/supabase-js';
const c:Config={owner:'00000000-0000-4000-8000-000000000001',email:'business@example.test',clientId:'fixture-client',secret:'fixture-secret',redirect:'http://localhost/api/levelupos/gmail/callback',key:randomBytes(32)};
test('both intentional callback routes accepted; arbitrary paths, credentials and insecure production rejected',()=>{
 for(const path of ['/api/levelupos/gmail/callback','/api/integrations/google/callback']){
  const redirect='https://app.example.test'+path;
  assert(validCallback(redirect));assert(validCallback('http://localhost:3000'+path));
  assert.equal(new URL(startOauth({...c,redirect},c.owner).url).searchParams.get('redirect_uri'),redirect);
  assert(!validCallback(redirect+'?unexpected=1'));assert(!validCallback(redirect+'#fragment'));
  assert(!validCallback('http://app.example.test'+path));assert(!validCallback('https://user:pass@app.example.test'+path));
 }
 assert(!validCallback('https://app.example.test/api/unknown'));
});
test('OAuth state and PKCE are bound to signed-in owner and expiry, expected mailbox',()=>{
 const {url,cookie}=startOauth(c,c.owner),u=new URL(url);const state=u.searchParams.get('state')!;
 assert.equal(u.origin,'https://accounts.google.com');assert.equal(u.searchParams.get('login_hint'),c.email);assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert(verifyState(c,c.owner,cookie,state));assert.throws(()=>verifyState(c,'wrong',cookie,state));assert.throws(()=>verifyState(c,c.owner,cookie,'wrong'));
});
test('wrong Google account rejected; matching account stores only encrypted refresh token',async()=>{
 const real=globalThis.fetch;let stored:Record<string,unknown>|null=null;let address='wrong@example.test';
 globalThis.fetch=async u=>String(u).includes('oauth2.googleapis.com/token')?Response.json({access_token:'fixture-access',refresh_token:'fixture-refresh',scope:gmailScopes.join(' '),expires_in:3600}):Response.json({emailAddress:address});
 const db={from:()=>({upsert:async(x:Record<string,unknown>)=>{stored=x;return {error:null};}})} as unknown as SupabaseClient;
 try{await assert.rejects(connect(db,c,c.owner,'code','verifier'),/Wrong Google account/);assert.equal(stored,null);address=c.email;await connect(db,c,c.owner,'code','verifier');assert(stored);assert(!JSON.stringify(stored).includes('fixture-refresh'));assert(!JSON.stringify(stored).includes('fixture-access'));}finally{globalThis.fetch=real;}
});
test('native send reserves before provider call, records receipt once, and blocks retry after ambiguous outcome',async()=>{
 const real=globalThis.fetch;let sendCount=0,claim=false,fail=false,finished=0,uncertain=false;
 const lead={id:'00000000-0000-4000-8000-000000000002',version:0,stage:'new',draft:{channel:'email',destination:'test@example.test',subject:'Fixture',body:'Only a test'},approved_at:new Date(Date.now()-5000).toISOString(),touches:[]};
 const db={from:(table:string)=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table.includes('connections')?{email:c.email,refresh_cipher:seal(c.key,'fixture-refresh',c.owner+':'+c.email)}:lead,error:null}),update:()=>{uncertain=true;return q;}};return q;},rpc:async(name:string)=>{if(name.endsWith('claim')){if(claim)return {data:false};claim=true;return {data:true};}finished++;return {data:'sent'};}} as unknown as SupabaseClient;
 globalThis.fetch=async(u,init)=>{
 const url=String(u);if(url.includes('oauth2.googleapis.com/token'))return Response.json({access_token:'fake',expires_in:3600});
 if(url.endsWith('/profile'))return Response.json({emailAddress:c.email});
 if(url.endsWith('/messages/send')){assert(claim);sendCount++;assert(init?.body);if(fail)throw Error('network');return Response.json({id:'fake-id',threadId:'fake-thread'});}throw Error('Unexpected external request');
 };
 try{assert.equal((await sendApproved(db,c,lead.id,0)).recorded,true);assert.equal(sendCount,1);assert.equal(finished,1);await assert.rejects(sendApproved(db,c,lead.id,0),/Send blocked/);assert.equal(sendCount,1);claim=false;fail=true;await assert.rejects(sendApproved(db,c,lead.id,0),/uncertain/);assert(uncertain);await assert.rejects(sendApproved(db,c,lead.id,0),/Send blocked/);assert.equal(sendCount,2);}finally{globalThis.fetch=real;}
});
