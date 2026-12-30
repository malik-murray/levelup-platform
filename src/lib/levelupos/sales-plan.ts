import type { Prospect } from './sales';

export const preparation = [
  { id: 'drafts', label: 'Review and personalize next email batch', minutes: 15 },
  { id: 'top-five', label: 'Choose five highest-fit prospects', minutes: 10 },
  { id: 'offer', label: 'Confirm founding offer and paid follow-on scope', minutes: 10 },
  { id: 'demo', label: 'Prepare a reusable demo with synthetic data', minutes: 15 },
  { id: 'discovery', label: 'Prepare discovery questions and next steps', minutes: 10 },
] as const;
export type PrepId = typeof preparation[number]['id'];
export const isPrepId = (value: unknown): value is PrepId =>
  preparation.some(task => task.id === value);
export type PreparationState = Partial<Record<PrepId, boolean>>;

export function salesClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const pick = (name: string) => parts.find(part => part.type === name)?.value ?? '';
  const hour = Number(pick('hour'));
  const weekday = !['Sat', 'Sun'].includes(pick('weekday'));
  return { day: pick('year') + '-' + pick('month') + '-' + pick('day'), weekday,
    outreachWindow: weekday && hour >= 9 && hour < 17 };
}
export function dayOffset(day: string, days: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function onDay(value: string | null | undefined, day: string) {
  return !!value && Number.isFinite(Date.parse(value)) && salesClock(new Date(value)).day === day;
}

export function firstClientProgress(leads: Prospect[], day: string) {
  let email = 0, linkedin = 0, phone = 0, followups = 0;
  for (const lead of leads) {
    lead.touches.forEach((touch, index) => {
      if (!onDay(touch.at, day)) return;
      if (touch.channel === 'email') email++;
      if (touch.channel === 'linkedin') linkedin++;
      if (touch.channel === 'phone') phone++;
      if (index > 0) followups++;
    });
  }
  const contacted = leads.filter(p => p.touches.length > 0).length;
  const replies = leads.filter(p => !!p.replied_at).length;
  return {
    email, linkedin, phone, followups, contacted, replies,
    repliesToday: leads.filter(p => onDay(p.replied_at, day)).length,
    discovery: leads.filter(p => !!p.discovery_at).length,
    discoveryToday: leads.filter(p => onDay(p.discovery_at, day)).length,
    proposals: leads.filter(p => p.stage === 'proposal').length,
    won: leads.filter(p => p.stage === 'won').length,
    replyRate: contacted ? replies / contacted : null,
  };
}
