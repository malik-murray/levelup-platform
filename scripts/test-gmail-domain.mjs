import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {seal,unseal,proof,rawMail,singleAddress,replyCandidate,plainText} from '../src/lib/levelupos/gmail-domain.ts';
test('tokens and OAuth state are authenticated and bound to owner',()=>{
 const key=randomBytes(32),token=seal(key,'synthetic-token','owner-a');
 assert.equal(unseal(key,token,'owner-a'),'synthetic-token');assert.throws(()=>unseal(key,token,'owner-b'));assert.throws(()=>unseal(randomBytes(32),token,'owner-a'));assert.notEqual(token,seal(key,'synthetic-token','owner-a'));assert.equal(proof('abc'),'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0');
});
test('single recipient, injection prevention and Unicode MIME body',()=>{
 assert(singleAddress('owner+test@example.test'));assert(!singleAddress('a@example.test,b@example.test'));assert(!singleAddress('a@example.test\r\nBcc:evil@example.test'));
 const uuid='00000000-0000-4000-8000-000000000001',raw=Buffer.from(rawMail('me@example.test','you@example.test','Hello 👋','line 1\nline 2',uuid),'base64url').toString();
 assert.match(raw,/To: you@example.test/);assert.match(raw,/Message-ID: <00000000-0000-4000-8000-000000000001@example.test>/);assert.equal(Buffer.from(raw.split('\r\n\r\n')[1],'base64').toString(),'line 1\nline 2');
 assert.throws(()=>rawMail('me@example.test','you@example.test','Hi\r\nBCC: evil@example.test','test',uuid));
});
test('only genuine-address inbound candidates; ignore auto-replies, sent and wrong senders',()=>{
 const m=(from,extra=[],labels=['INBOX'])=>({id:'reply',internalDate:'2000',labelIds:labels,payload:{headers:[{name:'From',value:from},{name:'To',value:'me@example.test'},...extra]}});
 const original={id:'sent',internalDate:'1000'};
 assert(replyCandidate(m('Firm <you@example.test>'),'you@example.test','me@example.test',original));
 assert(!replyCandidate(m('you@example.test',[{name:'Auto-Submitted',value:'auto-replied'}]),'you@example.test','me@example.test',original));
 assert(!replyCandidate(m('bad@example.test'),'you@example.test','me@example.test',original));
 assert(!replyCandidate(m('you@example.test',[],['SENT']),'you@example.test','me@example.test',original));
 assert.equal(plainText({mimeType:'text/html',body:{data:'abc'}}),'');assert.equal(plainText({parts:[{mimeType:'text/plain',body:{data:Buffer.from('Hello').toString('base64url')}}]}),'Hello');
});
