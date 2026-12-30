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
