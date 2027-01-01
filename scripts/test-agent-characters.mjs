import test from 'node:test';
import assert from 'node:assert/strict';
import {AGENT_CHARACTERS,characterForPath,characterQuestion,characterDestination} from '../src/lib/levelupos/agent-characters.ts';
test('all six research agents have distinct avatars and exact inbox destinations',()=>{
 for(const id of ['sales','career','finance','funding','contracting','markets']){
  assert.equal(characterQuestion(id),'/levelupos/ask?agent='+id);
  assert.ok(AGENT_CHARACTERS[id].name);
 }
 assert.equal(new Set(Object.values(AGENT_CHARACTERS).map(a=>a.name)).size,Object.keys(AGENT_CHARACTERS).length);
});
test('context follows the specific app, including its descendants',()=>{
 const cases={'/levelupos/sales':'sales','/levelupos/business':'sales','/career/applications':'career','/resume/archive':'career','/finance/budget/category/a':'finance','/markets/TSLA':'markets','/levelupos/funding':'funding','/levelupos/contracts':'contracting','/levelupos/opportunities':'funding','/fitness/sessions/abc':'workout','/levelupos':'manager','/levelupos/chief-of-staff':'chief','/levelupos/calendar':'chief','/levelupos/performance':'usage','/levelupos/development':'development','/newsfeed/settings':'news'};
 for(const [route,id] of Object.entries(cases))assert.equal(characterForPath(route),id,route);
 assert.equal(characterDestination('finance'),'/finance/agent');
});
test('do not invent inbox support for other roles or match lookalike / guest paths',()=>{
 for(const id of ['chief','workout','manager','usage','development','design','news','reliability'])assert.equal(characterQuestion(id),null);
 for(const route of ['/','/guest/finance','/preview/fitness','/levelupos/preview','/levelupos/ask','/levelupos/context','/login','/finance-example','/dashboard'])assert.equal(characterForPath(route),null,route);
});
