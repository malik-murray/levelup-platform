export function wellnessDay(d=new Date()):string {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
export function parseWellnessMinutes(input:string):number|null {
    if(!input.trim())return null;
    const n=Number(input);
    if(!Number.isInteger(n)||n<0||n>1440)throw new Error('Activity minutes must be a whole number from 0 to 1440.');
    return n;
}
export function wellnessTotals(rows: {basketball_minutes:number|null;mobility_minutes:number|null;recovery_minutes:number|null}[]){
    return rows.reduce((total,row)=>({
        basketballDays:total.basketballDays+Number((row.basketball_minutes??0)>0),
        mobilityMinutes:total.mobilityMinutes+(row.mobility_minutes??0),
        recoveryMinutes:total.recoveryMinutes+(row.recovery_minutes??0),
    }),{basketballDays:0,mobilityMinutes:0,recoveryMinutes:0});
}