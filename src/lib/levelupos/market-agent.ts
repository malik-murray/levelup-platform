export type MarketAsset = {ticker:string;asset_type:string;price:number|null;price_as_of:string|null;week_change_pct:number|null;price_source:string|null;news:{title:string;date:string;url:string;summary:string}[];outlook:string;risks:string;coverage:string};
export type MarketReport = {report_date:string;checked_at:string;window_start:string;window_end:string;status:'complete'|'partial'|'unavailable';watchlist_count:number;assets:MarketAsset[];finance_status:'complete'|'partial'|'unavailable';finance_context:string;moves:{action:string;reason:string;conditions:string}[];coverage:string};
export type MarketWatchItem = {ticker:string;asset_type:string};
export type MarketPreview = {reportDate:string|null;checkedAt?:string|null;status:MarketReport['status']|null;financeStatus:MarketReport['finance_status']|null;watchlistCount:number;coveredCount:number;tickers:{ticker:string;change:number|null}[];action:string|null};
export const marketKey = (v:MarketWatchItem) => v.ticker.toUpperCase() + ':' + v.asset_type.toLowerCase();
export function sourceUrl(value:unknown):string|null { if(typeof value!=='string')return null;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password ? u.href:null;}catch{return null;} }
export const amount=(n:number|null)=>typeof n==='number'&&Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits: n<1?6:2}).format(n):'—';
export const changeLabel=(n:number|null)=>typeof n==='number'&&Number.isFinite(n)?(n>=0?'+':'')+n.toFixed(2)+'%':'—';
export const marketStatus=(s:MarketReport['status']|null)=>s==='complete'?'Coverage reported complete':s==='partial'?'Partial coverage':s==='unavailable'?'Unavailable':'Waiting for report';
