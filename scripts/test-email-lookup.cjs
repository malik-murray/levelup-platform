// Run with node --test scripts/test-email-lookup.cjs. All network reads are fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
function load(name) {
  const source = fs.readFileSync(__dirname + '/../src/lib/levelupos/' + name + '.ts','utf8');
  const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,
    target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports = {};
  new Function('require','exports',js)(id => id==='./sales' ? load('sales') : require(id), exports);
  return exports;
}
const {discoverContacts,extractContacts,officialPage} = load('sales-contacts');
const domain='example.org', root='https://example.org/';
const lead={research_domain:domain,research_evidence:{website:root,contact:{url:root+'contact',detail:''},team:{url:root+'people'}}};
test('only same-domain published professional addresses',()=>{
  const html='<a href="mailto:Owner%40example.org?subject=hi">Email</a> jobs@example.org recruitment@example.org fake@another.org <script>foo@example.org</script>';
  assert.deepEqual(extractContacts(html,root,domain).email,[{destination:'owner@example.org',source:root}]);
  for(const u of ['https://example.org.evil.com','https://127.0.0.1','http://example.org','https://user@example.org'])assert.equal(officialPage(u,domain),undefined);
});
test('follows team pages, records source and distinguishes partial failures',async()=>{
  const result=await discoverContacts(lead,async url=>{
    if(url===root+'contact')throw Error('Unavailable');
    if(url===root+'people')return '<a href="/leadership/jane">Director</a><a href="https://other.com/team">Other</a>';
    return url.endsWith('/jane')?'jane@example.org':'';
  });
  assert.equal(result.failed,1);assert.equal(result.checked,3);
  assert.deepEqual(result.email,[{source:root+'leadership/jane',destination:'jane@example.org'}]);
});
test('bounded crawl and deduplication',async()=>{
  let n=0;
  const result=await discoverContacts(lead,async()=>{n++;return 'info@example.org '+Array.from({length:20},(_,i)=>'<a href="/team/'+i+'">Team</a>').join('')});
  assert.equal(n,9);assert.equal(result.email.length,1);
});
test('unavailable sites count as failures',async()=>{
  const r=await discoverContacts(lead,async()=>{throw Error('offline')});
  assert.equal(r.failed,3);assert.equal(r.checked,0);assert.deepEqual(r.email,[]);
});
