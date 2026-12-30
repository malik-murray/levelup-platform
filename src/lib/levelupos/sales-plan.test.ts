import { dayOffset, firstClientProgress, isPrepId, preparation, salesClock } from './sales-plan';
import type { Prospect } from './sales';

describe('first client sales plan', () => {
  it('uses Eastern time and closes overnight, on weekends and at 5pm', () => {
    expect(salesClock(new Date('2026-12-30T05:53:00Z'))).toEqual({ day: '2026-12-30', weekday: true, outreachWindow: false });
    expect(salesClock(new Date('2026-12-30T04:59:00Z')).day).toBe('2026-12-29');
    expect(salesClock(new Date('2026-12-30T14:00:00Z')).outreachWindow).toBe(true);
    expect(salesClock(new Date('2026-12-30T22:00:00Z')).outreachWindow).toBe(false);
    expect(salesClock(new Date('2027-01-02T15:30:00Z')).outreachWindow).toBe(false);
    expect(salesClock(new Date('2026-07-06T13:00:00Z')).outreachWindow).toBe(true);
    expect(dayOffset('2027-01-01', -1)).toBe('2026-12-31');
  });
  it('counts CRM touches by date and channel, and distinguishes follow-ups', () => {
    const leads = [
      { stage: 'won', touches: [
        { channel: 'email', at: '2026-12-30T04:59:00Z' },
        { channel: 'email', at: '2026-12-30T14:00:00Z' },
        { channel: 'linkedin', at: '2026-12-30T15:00:00Z' },
      ], replied_at: '2026-12-30T19:00:00Z', discovery_at: '2026-12-30T20:00:00Z' },
      { stage: 'proposal', touches: [{ channel: 'phone', at: '2026-12-30T18:00:00Z' }] },
      { stage: 'new', touches: [] },
    ] as Prospect[];
    expect(firstClientProgress(leads, '2026-12-30')).toEqual({
      email: 1, linkedin: 1, phone: 1, followups: 2, contacted: 2, replies: 1,
      repliesToday: 1, discovery: 1, discoveryToday: 1, proposals: 1, won: 1, replyRate: 0.5,
    });
    expect(firstClientProgress([], '2026-12-30').replyRate).toBeNull();
  });
  it('restricts preparation to the daily checklist', () => {
    expect(preparation.reduce((s, task) => s + task.minutes, 0)).toBe(60);
    expect(isPrepId('demo')).toBe(true);
    expect(isPrepId('send')).toBe(false);
  });
});
