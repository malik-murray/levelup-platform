import type { Draft, Prospect } from './sales';

type Angle = { sector?: 'AEC' | 'HVAC' | 'Law'; match: RegExp; subject: string; task: string; gain: string };
const angles: Angle[] = [
  { sector: 'AEC', match: /proposal|\brf[pqi]\b|boilerplate|technical contribution/i, subject: 'More competitive proposals', task: 'coordinating proposal contributions and keeping deadlines on track', gain: 'developing stronger proposals, protecting billable time and pursuing more opportunities' },
  { sector: 'AEC', match: /estimat|\bbids?\b|takeoff|scope change|change.order/i, subject: 'More competitive bids', task: 'coordinating scope details and tracking bid requirements', gain: 'preparing competitive bids and protecting project margins' },
  { sector: 'AEC', match: /submittal|document control|project coordinat/i, subject: 'Less project administration', task: 'tracking document requests and administrative handoffs', gain: 'keeping project work moving and protecting productive staff time' },
  { sector: 'HVAC', match: /dispatch|work order/i, subject: 'More productive service days', task: 'coordinating service requests and dispatch handoffs', gain: 'completing more billable service work and reducing scheduling friction' },
  { sector: 'Law', match: /intake|consultation|client engagement/i, subject: 'More time for prospective clients', task: 'coordinating intake requests and consultation follow-ups', gain: 'connecting with more prospective clients and protecting billable time' },
  { sector: 'HVAC', match: /estimate follow.up|service call|booking|callback/i, subject: 'More revenue opportunities', task: 'tracking incoming requests and follow-ups', gain: 'booking more work and reducing missed opportunities' },
  { match: /schedul|appointment/i, subject: 'Less scheduling pressure', task: 'coordinating appointments and scheduling handoffs', gain: 'serving more customers and reclaiming staff time' },
];
const fallback = { subject: 'More time for higher-value work', task: 'repetitive administrative coordination', gain: 'serving customers and growing without unnecessary overhead' };
const normalize = (s: string) => s.trim().toLowerCase();
const optOut = 'If you prefer no further emails, just reply “no thanks.”';

// The scheduler's company-specific copy is preferred. For legacy suggestions, use
// a conservative, evidence-led local rewrite without a paid model call.
export function outcomeEmailDraft(p: Prospect, destination: string, sender: string): Draft {
  const e = p.research_evidence;
  const role = e?.job.title.trim() || '';
  const original = p.suggestions.email_body.trim();
  const subject = p.suggestions.email_subject.trim();
  const firm = p.title.replace(/[,\s]+(?:inc\.?|llc|ltd\.?)$/i, '').trim() || p.title;
  const specific = normalize(original).includes(normalize(firm)) && (!!role && normalize(original).includes(normalize(role)));
  if (specific && subject && /15[ -]minute/i.test(original) && !/20[ -]minute|\[[^\]]+\]|https?:\/\/|\bguarantee(?:d|s)?\b/i.test(original) &&
      /(?:30%|enterprise|billable|revenue|profit|competitive)/i.test(original)) {
    const body = /no further emails|opt.out|unsubscribe/i.test(original) ? original : original + '\n\n' + optOut;
    return {channel:'email', destination, subject, body};
  }
  const evidence = e?.job.detail || '';
  // Prefer the sourced responsibility over the title, then use a generic
  // conditional angle when the evidence does not establish a specific task.
  const sector = e?.sector;
  const available = sector ? angles.filter(a => !a.sector || a.sector === sector) : angles;
  const angle = available.find(a => a.match.test(evidence)) || available.find(a => a.match.test(role)) || fallback;
  const contact = e?.contact;
  const intro = contact?.direct_buyer && normalize(contact.destination) === normalize(destination) &&
    /^[A-Z][a-z'-]+ [A-Z]/.test(contact.buyer) ? 'Hi ' + contact.buyer.split(' ')[0] + ',' : 'Hi,';
  const signal = role ? 'I came across ' + firm + '’s ' + role + ' opening and saw an opportunity to help your team reclaim valuable time.' :
    'I wanted to explore whether Level Up Solutions could help ' + firm + ' reclaim valuable time.';
  const vision = 'Imagine if your team could spend less time ' + angle.task + ' — and more time ' + angle.gain + '.';
  return { channel:'email', destination, subject: (angle.subject + ' at ' + firm).slice(0, 200),
    body: [intro, signal, vision,
      'At Level Up Solutions, we build custom automations that help businesses reduce repetitive work, support their staff and grow more efficiently.',
      'I’ve personally designed and developed enterprise workflows supporting teams of hundreds and programs managing billions of dollars, including an automated intake system that increased throughput by 30%.',
      'Would you be open to a brief, 15-minute conversation next week to explore what this could look like for ' + firm + '?',
      'Best,\nMalik Murray\nFounder | Level Up Solutions\n' + sender, optOut].join('\n\n') };
}
