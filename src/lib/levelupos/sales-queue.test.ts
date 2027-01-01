import { countReadyReserves, emailReadyDestination, linkedinReadyDestination, EMAIL_RESERVE_TARGET, LINKEDIN_RESERVE_TARGET, REFILL_DAILY_CAP } from './sales-queue';
import type { Prospect } from './sales';

const unused = {
  id: 'one', version: 1, title: 'Fixture', stage: 'new', touches: [], replied_at: null, approved_at: null,
  draft: { channel: 'email', destination: 'work@example.test', subject: 'Subject', body: 'Email body' },
  suggestions: { email_body: 'Email body', linkedin_body: 'LinkedIn body' },
  research_evidence: {
    contact: { channel: 'email', destination: 'work@example.test', url: 'https://example.test/contact' },
    alternatives: { linkedin: { destination: 'https://www.linkedin.com/in/example-person/', source: 'https://example.test/team' } },
  },
} as unknown as Prospect;

test('inventory targets stay 100/100 with a finite refill cap', () => {
  expect(EMAIL_RESERVE_TARGET).toBe(100);
  expect(LINKEDIN_RESERVE_TARGET).toBe(100);
  expect(REFILL_DAILY_CAP).toBe(3);
});

test('one unused prospect can count toward both sourced queues', () => {
  expect(emailReadyDestination(unused)).toBe('work@example.test');
  expect(linkedinReadyDestination(unused)).toBe('https://www.linkedin.com/in/example-person/');
  expect(countReadyReserves([unused, { ...unused, id: 'dup' }])).toEqual({ email: 1, linkedin: 1 });
});

test('email-ready without a sourced LinkedIn destination does not count toward LinkedIn', () => {
  const emailOnly = { ...unused, research_evidence: { contact: unused.research_evidence!.contact } } as Prospect;
  expect(emailReadyDestination(emailOnly)).toBe('work@example.test');
  expect(linkedinReadyDestination(emailOnly)).toBe('');
  expect(countReadyReserves([emailOnly])).toEqual({ email: 1, linkedin: 0 });
});

test('unsourced LinkedIn URLs and used or opted-out rows are excluded', () => {
  const unsourced = { ...unused, research_evidence: { alternatives: { linkedin: { destination: 'https://www.linkedin.com/in/example-person/', source: '' } } } } as unknown as Prospect;
  expect(linkedinReadyDestination(unsourced)).toBe('');
  expect(emailReadyDestination({ ...unused, stage: 'opt_out' })).toBe('');
  expect(linkedinReadyDestination({ ...unused, touches: [{ channel: 'email' }] } as unknown as Prospect)).toBe('');
  expect(linkedinReadyDestination({ ...unused, suggestions: { ...unused.suggestions, linkedin_body: '' } })).toBe('');
});
