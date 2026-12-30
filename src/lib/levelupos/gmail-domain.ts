import { offerHtml } from './offer-html.js';
// Pure Gmail protocol helpers; no access to credentials or external network.
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
export const gmailScopes = ['https://www.googleapis.com/auth/gmail.send','https://www.googleapis.com/auth/gmail.readonly'];
export const singleAddress = (s: string) => /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(s) && !s.includes('..') && s.length <= 254;
export function seal(key: Buffer, value: string, aad: string) {
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(aad));
 const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),data.toString('base64url')].join('.');
}
export function unseal(key: Buffer, value: string, aad: string) {
 const [v,iv,tag,data,...extra]=value.split('.');if(v!=='v1'||!iv||!tag||!data||extra.length)throw Error('Invalid encrypted value');
 const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));decipher.setAAD(Buffer.from(aad));decipher.setAuthTag(Buffer.from(tag,'base64url'));
 return Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8');
}
export const proof = (v:string)=>createHash('sha256').update(v).digest('base64url');
export function rawMail(from:string,to:string,subject:string,body:string,id:string){
 if(!singleAddress(from)||!singleAddress(to)||/[\r\n\u0000]/.test(subject)||!subject.trim()||subject.length>200||!body.trim()||body.length>5000||!(/^[a-f0-9-]{36}$/.test(id))) throw Error('Invalid saved email.');
 const chunks:string[]=[];let chunk='';for(const ch of subject){if(Buffer.byteLength(chunk+ch)>36){chunks.push(chunk);chunk='';}chunk+=ch;}if(chunk)chunks.push(chunk);
 const encoded=chunks.map(x=>'=?UTF-8?B?'+Buffer.from(x,'utf8').toString('base64')+'?=').join('\r\n ');
 const encodedBody=Buffer.from(body,'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n')??'';
 const html=offerHtml(body);
 const boundary='levelup-'+id;
 const plain=['Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encodedBody];
 const parts=html ? ['Content-Type: multipart/alternative; boundary="'+boundary+'"','','--'+boundary,...plain,
   '--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: base64','',
   Buffer.from(html,'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '', '--'+boundary+'--',''] : plain;
 return Buffer.from(['From: '+from,'To: '+to,'Subject: '+encoded,'Message-ID: <'+id+'@'+from.split('@')[1]+'>','MIME-Version: 1.0',...parts].join('\r\n')).toString('base64url');
}
export type GmailMessage={id:string;threadId?:string;internalDate?:string;labelIds?:string[];payload?:{headers?:{name:string;value:string}[];mimeType?:string;body?:{data?:string};parts?:GmailMessage['payload'][]}};
export function header(m:GmailMessage,n:string){return m.payload?.headers?.find(h=>h.name.toLowerCase()===n.toLowerCase())?.value??'';}
export function sender(s:string){const m=s.match(/<([^<>]+)>\s*$/);const a=(m?m[1]:s).trim().toLowerCase();return singleAddress(a)?a:'';}
export function replyCandidate(m:GmailMessage,recipient:string,mailbox:string,original:GmailMessage){
 const from=sender(header(m,'From')),to=header(m,'To').split(',').map(sender);
 const at=Number(m.internalDate),sent=Number(original.internalDate);
 return m.id!==original.id&&Number.isFinite(at)&&at>sent&&from===recipient.toLowerCase()&&to.includes(mailbox.toLowerCase())&&
  !m.labelIds?.includes('SENT')&&!m.labelIds?.some(x=>['SPAM','TRASH','DRAFT'].includes(x))&&
  !header(m,'List-Id')&&!header(m,'Auto-Submitted').match(/^(?!no$).+/i)&&!header(m,'Precedence').match(/bulk|list|junk|auto_reply/i)&&
  !header(m,'Content-Type').match(/multipart\/report/i)&&!header(m,'Subject').match(/^(?:automatic reply|out of office|undeliverable|delivery status)/i);
}
export function plainText(p:GmailMessage['payload']):string{
 if(!p)return '';if(p.mimeType==='text/plain'&&p.body?.data)return Buffer.from(p.body.data,'base64url').toString('utf8').slice(0,12000);
 for(const part of p.parts??[]){const t=plainText(part);if(t)return t;}return '';
}
