import type {SupabaseClient} from '@supabase/supabase-js';
import {easternDay} from '@/lib/levelupos/chief';
export type ReviewRow={id:string;account_id:string;date:string;amount:number;source_name:string|null;source_note:string|null;iso_currency_code:string|null;pending:boolean;bank_transfer:boolean;suggested_category_id:string|null;draft_name:string|null;draft_note:string|null;draft_category_id:string|null;draft_is_transfer:boolean|null;version:number;created_at:string};
export type ReviewCategory={id:string;name:string;type:string};
export type ReviewSummary={review_count:number;ready_count:number;unreviewed_spend:number;ledger_spend:number;ledger_income:number};
export type ReviewInbox={rows:ReviewRow[];categories:ReviewCategory[];accounts:{id:string;name:string}[];summary:ReviewSummary;truncated:boolean};
export const reviewFields='id,account_id,date,amount,source_name,source_note,iso_currency_code,pending,bank_transfer,suggested_category_id,draft_name,draft_note,draft_category_id,draft_is_transfer,version,created_at';
export function monthStart(now=new Date()){return easternDay(now).slice(0,7)+'-01';}
export async function reviewSummary(db:SupabaseClient):Promise<ReviewSummary>{
 const r=await db.rpc('levelupos_transaction_review_summary',{p_month:monthStart()});if(r.error||!r.data)throw Error('Ledger summary unavailable.');
 const raw=r.data as Record<keyof ReviewSummary,unknown>,out={} as ReviewSummary;
 for(const k of ['review_count','ready_count','unreviewed_spend','ledger_spend','ledger_income'] as const){const n=Number(raw[k]);if(!Number.isFinite(n)||n<0)throw Error('Ledger summary unavailable.');out[k]=n;}
 return out;
}
export async function reviewInbox(db:SupabaseClient,userId:string):Promise<ReviewInbox>{
 const [rows,categories,accounts,summary]=await Promise.all([
  db.from('levelupos_transaction_review').select(reviewFields).eq('user_id',userId).is('removed_at',null).order('pending',{ascending:true}).order('created_at',{ascending:false}).limit(101),
  db.from('categories').select('id,name,type').eq('user_id',userId).eq('kind','category').eq('is_archived',false).order('name'),
  db.from('accounts').select('id,name').eq('user_id',userId).order('name'),
  reviewSummary(db),
 ]);
 if(rows.error||categories.error||accounts.error)throw Error('Transaction review inbox unavailable.');
 return {rows:(rows.data??[]).slice(0,100) as ReviewRow[],categories:(categories.data??[]) as ReviewCategory[],accounts:(accounts.data??[]) as {id:string;name:string}[],summary,truncated:(rows.data?.length??0)>100};
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type ReviewEdit={id:string;version:number;name:string;note:string;category_id:string|null;is_transfer:boolean;confirm:boolean};
export function validateReviewEdit(value:unknown):ReviewEdit{
 if(!value||typeof value!=='object')throw Error('Invalid review.');const v=value as Record<string,unknown>;
 if(typeof v.id!=='string'||!uuid.test(v.id)||typeof v.version!=='number'||!Number.isInteger(v.version)||v.version<0||v.version>2147483647)throw Error('Invalid review version.');
 if(typeof v.name!=='string'||v.name.trim().length<1||v.name.trim().length>240||typeof v.note!=='string'||v.note.length>1000)throw Error('Enter a name (1–240 characters) and optional note (up to 1,000).');
 if(v.category_id!==null&&(typeof v.category_id!=='string'||!uuid.test(v.category_id)))throw Error('Choose a category.');
 if(typeof v.is_transfer!=='boolean'||typeof v.confirm!=='boolean')throw Error('Choose a review action.');
 if(v.confirm&&!v.is_transfer&&!v.category_id)throw Error('Choose a category before confirming.');
 return {id:v.id,version:v.version,name:v.name.trim(),note:v.note,category_id:v.category_id as string|null,is_transfer:v.is_transfer,confirm:v.confirm};
}
