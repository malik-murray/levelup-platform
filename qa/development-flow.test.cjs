const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allowDevelopmentPost}=require('./development-flow.cjs');
const cfg={mode:'preview',app:'https://preview.example.test'};
const req=(url=cfg.app+'/levelupos/development',method='POST',body='action=approve&id=123')=>({url:()=>url,method:()=>method,postData:()=>body});
const state=()=>({action:'approve',token:'123',verified:true,used:false});
test('one-use narrow mutation gate, preview only',()=>{
  const s=state(); assert(allowDevelopmentPost(cfg,req(),s));assert(!allowDevelopmentPost(cfg,req(),s));
  assert(!allowDevelopmentPost({...cfg,mode:'production-public'},req(),state()));
  assert(!allowDevelopmentPost(cfg,req('https://production.example.test/levelupos/development'),state()));
  assert(!allowDevelopmentPost(cfg,req(cfg.app+'/api/cron'),state()));
  assert(!allowDevelopmentPost(cfg,req(undefined,'GET'),state()));
  assert(!allowDevelopmentPost(cfg,req(undefined,undefined,'action=decline&id=123'),state()));
  assert(!allowDevelopmentPost(cfg,req(undefined,undefined,'action=approve&id=456'),state()));
  assert(!allowDevelopmentPost(cfg,req(),{...state(),verified:false}));
  assert(!allowDevelopmentPost(cfg,req(),null));
});

const {savedRedirect}=require('./development-flow.cjs');
test('saved redirect accepts only the exact success GET on the isolated origin',()=>{
  const url=cfg.app+'/levelupos/development?result=saved';
  assert.equal(savedRedirect(cfg.app,{location:'/levelupos/development?result=saved'}),url);
  assert.equal(savedRedirect(cfg.app,{'x-action-redirect':'/levelupos/development?result=saved;push'}),url);
  assert.equal(savedRedirect(cfg.app,{location:url,'x-action-redirect':'/levelupos/development?result=saved;replace'}),url);
  for(const bad of ['https://production.example.test/levelupos/development?result=saved','/levelupos/development?result=stale','/levelupos/development?result=saved&x=y','/api/cron?result=saved','/levelupos/development?result=saved#x'])
    assert.equal(savedRedirect(cfg.app,{location:bad}),null);
  assert.equal(savedRedirect(cfg.app,{location:url,'x-action-redirect':'https://evil.example.test/levelupos/development?result=saved;push'}),null);
  assert.equal(savedRedirect(cfg.app,{}),null);
});

test('approval diagnostic phases expose only allowlisted server result codes',async()=>{
  const {confirmDevelopmentSave}=require('./development-flow.cjs');
  for(const [location,phase] of [
    ['/levelupos/development?result=stale','server-result-stale'],
    ['/levelupos/development?result=private-data','success-redirect'],
    ['https://other.example.test/levelupos/development?result=error','success-redirect']
  ]){
    const phases=[];
    const page={waitForResponse:async()=>({ok:()=>true,status:()=>303,headers:()=>({location})})};
    await assert.rejects(confirmDevelopmentSave(page,async()=>{}, {used:true}, cfg.app,p=>phases.push(p)),/Exact server success redirect missing/);
    assert.equal(phases.at(-1),phase);
    assert(!phases.join(' ').includes('private-data'));
  }
});
