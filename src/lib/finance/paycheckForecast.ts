export const PAYCHECK_PLANNER_SOURCE = 'paycheck_planner_v1';

export type Entry = { id: string; date: string; label: string; kind: 'income' | 'outflow'; amount: string };
export type PlannerDraft = {
  openingDate: string; openingBalance: string; endDate: string;
  openingConfirmed: boolean; commitmentsConfirmed: boolean; payConfirmed: boolean; entries: Entry[];
};
export type ForecastRow = { id: string; date: string; label: string; kind: Entry['kind']; amountCents: number; balanceCents: number };
export type Forecast = { rows: ForecastRow[]; openingCents: number; endingCents: number; minimumCents: number; incomeCents: number; outflowCents: number };
const day = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s+'T12:00:00Z')) && new Date(s+'T12:00:00Z').toISOString().slice(0,10) === s;
export function cents(s: unknown, allowNegative = false): number | null {
  if (typeof s !== 'string' || !(allowNegative ? /^-?\d{1,9}(\.\d{1,2})?$/ : /^\d{1,9}(\.\d{1,2})?$/).test(s.trim())) return null;
  const n = Math.round(Number(s.trim()) * 100);
  return Number.isSafeInteger(n) ? n : null;
}
export function parsePlannerDraft(value: unknown): PlannerDraft | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!day(v.openingDate) || !day(v.endDate) || typeof v.openingBalance !== 'string' || v.openingBalance.length > 20 || !Array.isArray(v.entries) || v.entries.length > 100) return null;
  const entries: Entry[] = [];
  const ids = new Set<string>();
  for (const raw of v.entries) {
    if (!raw || typeof raw !== 'object') return null;
    const e = raw as Record<string, unknown>;
    if (typeof e.id !== 'string' || !e.id || e.id.length > 100 || ids.has(e.id) || !day(e.date) || typeof e.label !== 'string' || e.label.length > 100 || typeof e.amount !== 'string' || e.amount.length > 20 || (e.kind !== 'income' && e.kind !== 'outflow')) return null;
    ids.add(e.id); entries.push({id:e.id,date:e.date,label:e.label,amount:e.amount,kind:e.kind});
  }
  return {openingDate:v.openingDate,endDate:v.endDate,openingBalance:v.openingBalance,openingConfirmed:v.openingConfirmed === true,commitmentsConfirmed:v.commitmentsConfirmed === true,payConfirmed:v.payConfirmed === true,entries};
}
export function calculatePaycheckForecast(draft: PlannerDraft): { forecast: Forecast | null; reason: string | null } {
  const d = parsePlannerDraft(draft);
  if (!d) return {forecast:null,reason:'Review invalid or duplicate entries.'};
  if (!d.openingConfirmed || !d.commitmentsConfirmed || !d.payConfirmed) return {forecast:null,reason:'Confirm opening available cash, all remaining commitments and expected income first.'};
  const opening = cents(d.openingBalance,true);
  const days = (Date.parse(d.endDate+'T12:00:00Z') - Date.parse(d.openingDate+'T12:00:00Z'))/86400000;
  if (opening === null || days < 0 || days > 92) return {forecast:null,reason:'Enter valid available cash and a forecast period of up to 92 days.'};
  const events = d.entries.map(e=>({...e, amountCents:cents(e.amount)}));
  if (events.some(e=>e.amountCents === null || e.amountCents <= 0 || !e.label.trim() || e.date < d.openingDate || e.date > d.endDate)) return {forecast:null,reason:'Enter a positive amount, label and an in-period date for every listed event.'};
  // Conservative same-day ordering: payments may clear before income arrives.
  events.sort((a,b)=>a.date.localeCompare(b.date) || (a.kind===b.kind?a.id.localeCompare(b.id):a.kind==='outflow'?-1:1));
  let running = opening, minimum = opening, income = 0, outflow = 0;
  const rows: ForecastRow[] = [];
  for (const e of events) {
    const amount = e.amountCents!;
    if(e.kind==='income'){ income += amount; running += amount; } else {outflow += amount; running -= amount;}
    minimum=Math.min(minimum,running);
    rows.push({id:e.id,date:e.date,label:e.label,kind:e.kind,amountCents:amount,balanceCents:running});
  }
  return {forecast:{rows,openingCents:opening,endingCents:running,minimumCents:minimum,incomeCents:income,outflowCents:outflow},reason:null};
}
