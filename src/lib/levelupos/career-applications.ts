export const stages=['considering','applied','eligible','referred','interview_scheduled','interviewed','offer','hired','not_referred','rejected','withdrawn'] as const;
export type ApplicationStage=typeof stages[number];
export const stageLabel:Record<ApplicationStage,string>={considering:'Considering',applied:'Applied',eligible:'Eligible / reviewed',referred:'Referred · awaiting interview',interview_scheduled:'Interview scheduled',interviewed:'Interview completed',offer:'Offer received',hired:'Hired',not_referred:'Not referred',rejected:'Not selected',withdrawn:'Withdrawn'};
export const closedStages:ApplicationStage[]=['hired','not_referred','rejected','withdrawn'];
export type ApplicationEdit={title:string;agency:string;announcement:string;usajobs_id:string|null;stage:ApplicationStage;applied_on:string|null;status_date:string;followup_on:string|null;interview_on:string|null;evidence:string;notes:string};
export type Application=ApplicationEdit&{id:string;version:number;created_at:string;updated_at:string;history:{stage:ApplicationStage;date:string;evidence:string;logged_at:string}[]};
export const fields='id,title,agency,announcement,usajobs_id,stage,applied_on,status_date,followup_on,interview_on,evidence,notes,history,version,created_at,updated_at';
const validDate=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function validateApplication(input:unknown):ApplicationEdit{
 if(!input||typeof input!=='object')throw Error('Invalid application.');const r=input as Record<string,unknown>;
 const bounded=(key:string,max:number,required=false)=>{const s=r[key];if(typeof s!=='string'||s.trim().length>max||required&&!s.trim())throw Error('Check '+key.replaceAll('_',' ')+'.');return s.trim();};
 const date=(key:string,required=false)=>{const v=r[key];if(v===null&&!required)return null;if(!validDate(v))throw Error('Check '+key.replaceAll('_',' ')+'.');return v;};
 if(!stages.includes(r.stage as ApplicationStage))throw Error('Choose an application stage.');
 if(r.usajobs_id!==null&&(typeof r.usajobs_id!=='string'||!/^\d{7,12}$/.test(r.usajobs_id)))throw Error('Enter the numerical USAJOBS control number, or leave it blank.');
 return {title:bounded('title',180,true),agency:bounded('agency',180),announcement:bounded('announcement',150),usajobs_id:r.usajobs_id as string|null,stage:r.stage as ApplicationStage,applied_on:date('applied_on'),status_date:date('status_date',true)!,followup_on:date('followup_on'),interview_on:date('interview_on'),evidence:bounded('evidence',3000),notes:bounded('notes',2000)};
}
/** Conservative suggestion only. User must review and explicitly save. */
export function suggestStage(notice:string):ApplicationStage|null{
 const s=notice.toLowerCase().replace(/[’]/g,"'");
 if(/\b(?:not referred|have not been referred|were not referred|not been referred|not eligible|ineligible)\b/.test(s))return 'not_referred';
 if(/\b(?:not selected|not been selected|position (?:has been|was) canceled|position cancelled)\b/.test(s))return 'rejected';
 if(/\b(?:referred to (?:the |a )?(?:hiring|selecting) (?:manager|official)|you (?:have been|were|are) referred|referral to the hiring manager)\b/.test(s))return 'referred';
 if(/\b(?:interview (?:is scheduled|has been scheduled|confirmation|scheduled)|confirmed interview)\b/.test(s))return 'interview_scheduled';
 if(/\b(?:tentative (?:job|employment) offer|formal (?:job|employment) offer|job offer)\b/.test(s))return 'offer';
 if(/\b(?:application (?:has been |was )?received|application submitted|successfully submitted)\b/.test(s))return 'applied';
 return null;
}
export function recommendation(a:ApplicationEdit):string{
 switch(a.stage){
 case 'considering':return 'Review qualifications, announcement and closing date.';
 case 'applied':return 'Check the official application portal for a status update.';
 case 'eligible':return 'Check whether the hiring agency has issued a referral.';
 case 'referred':return 'Prepare STAR interview examples and check for an interview invitation.';
 case 'interview_scheduled':return 'Confirm interview instructions and prepare examples.';
 case 'interviewed':return 'Log follow-up and check for the agency decision.';
 case 'offer':return 'Review written offer terms, conditions and response deadline.';
 default:return 'Keep the record for your application history.';
 }
}
