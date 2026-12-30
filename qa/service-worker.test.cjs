const {test}=require('node:test');
const assert=require('node:assert/strict');
const {registerOptionalServiceWorker}=require('../src/lib/serviceWorkerRegistration.ts');

test('optional service worker still registers and updates normally', async()=>{
  const calls=[];
  await registerOptionalServiceWorker({register: async path=>{
    calls.push(path);
    return {update: async()=>calls.push('update')};
  }});
  assert.deepEqual(calls,['/sw.js','update']);
});

test('registration rejection does not surface as an unhandled browser error', async()=>{
  await assert.doesNotReject(()=>registerOptionalServiceWorker({register: async()=>{throw Error('Service Worker registration blocked by Playwright');}}));
});

test('registration update rejection remains non-fatal', async()=>{
  await assert.doesNotReject(()=>registerOptionalServiceWorker({register: async()=>({update: async()=>{throw Error('Worker update denied');}})}));
});

test('a policy-blocked browser may return no registration, which remains non-fatal', async()=>{
  await assert.doesNotReject(()=>registerOptionalServiceWorker({register: async()=>undefined}));
});
