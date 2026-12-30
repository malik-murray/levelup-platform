import type { Draft, Prospect } from './sales';

type Angle = { sector?: 'AEC' | 'HVAC' | 'Law'; match: RegExp; subject: string; task: string; gain: string };
const angles: Angle[] = [
  { sector:'HVAC', match:/renewal|service agreement/i, subject:'Turn routine service visits into more renewals', task:'matching service visits to upcoming renewals', gain:'keeping loyal customers and protecting recurring revenue' },
  { sector:'Law', match:/retainer|signature/i, subject:'Make it easier for new clients to sign', task:'checking which forms still need signatures', gain:'helping prospective clients complete intake' },
  { sector:'Law', match:/missing documents|missing records|uploads/i, subject:'Spend more time with clients than chasing paperwork', task:'checking records and requesting missing documents', gain:'helping clients move their files forward' },
  { sector:'Law', match:/bilingual|reschedul/i, subject:'Save more consultation slots after cancellations', task:'confirming appointments and coordinating rescheduling', gain:'keeping attorney calendars full' },
  { sector: 'AEC', match: /proposal|\brf[pqi]\b|boilerplate|technical contribution/i, subject: 'Give proposal teams more time to win work', task: 'coordinating proposal contributions and keeping deadlines on track', gain: 'developing stronger proposals, protecting billable time and pursuing more opportunities' },
  { sector: 'AEC', match: /estimat|\bbids?\b|takeoff|scope change|change.order/i, subject: 'Protect bid margins when scope changes', task: 'coordinating scope details and tracking bid requirements', gain: 'preparing competitive bids and protecting project margins' },
  { sector: 'AEC', match: /submittal|document control|project coordinat/i, subject: 'Catch project delays before they eat into margins', task: 'tracking document requests and administrative handoffs', gain: 'keeping project work moving and protecting productive staff time' },
  { sector: 'HVAC', match: /dispatch|work order/i, subject: 'Keep technicians booked on busy days', task: 'coordinating service requests and dispatch handoffs', gain: 'completing more billable service work and reducing scheduling friction' },
  { sector: 'Law', match: /intake|consultation|client engagement/i, subject: 'Turn more inquiries into booked consultations', task: 'coordinating intake requests and consultation follow-ups', gain: 'connecting with more prospective clients and protecting billable time' },
  { sector: 'HVAC', match: /estimate follow.up|service call|booking|callback/i, subject: 'Turn more callbacks into booked service calls', task: 'tracking incoming requests and follow-ups', gain: 'booking more work and reducing missed opportunities' },
  { match: /schedul|appointment/i, subject: 'Keep appointment slots filled with fewer calls', task: 'coordinating appointments and scheduling handoffs', gain: 'serving more customers and reclaiming staff time' },
];
const fallback = { subject: 'Make room for growth without extra admin', task: 'repetitive administrative coordination', gain: 'serving customers and growing without unnecessary overhead' };
const normalize = (s: string) => s.trim().toLowerCase();
const optOut = 'If you prefer no further emails, just reply “no thanks.”';

const proof = 'I’ve personally designed and developed federal automation systems for teams of hundreds supporting programs that manage billions of dollars. As the sole developer, I built an intake system that increased throughput by 53%.';
const offer = [
  'I recently launched Level Up Solutions and am selecting three businesses for one custom automation each as I build my commercial portfolio.',
  'No Charge and no ongoing commitment.',
  'I’d simply ask for honest feedback and, if you’re satisfied with the results, a testimonial and a referral.',
].join('\n\n');

export function foundingEmail(body: string) {
  if (!body.trim() || body.includes(offer)) return body;
  const paragraphs = body.trim().split(/\n\s*\n/);
  const ask = paragraphs.findIndex(p => /15[ -]minute/i.test(p));
  const closing = paragraphs.findIndex(p => /^(best[ ,]|malik(?: murray)?$|thanks,|regards,|if you prefer|to opt out)/im.test(p));
  const index = ask > 0 ? ask : closing > 0 ? closing : paragraphs.length;
  paragraphs.splice(index, 0, offer);
  if (!/no further emails|opt.out|unsubscribe|to opt out/i.test(body)) paragraphs.push(optOut);
  return paragraphs.join('\n\n');
}

// The scheduler's company-specific copy is preferred. For legacy suggestions, use
// a conservative, evidence-led local rewrite without a paid model call.
export function outcomeEmailDraft(p: Prospect, destination: string, sender: string): Draft {
  const e = p.research_evidence;
  const role = e?.job.title.trim() || '';
  const original = p.suggestions.email_body.trim();
  const subject = p.suggestions.email_subject.trim();
  const firm = p.title.replace(/[,\s]+(?:inc\.?|llc|ltd\.?)$/i, '').trim() || p.title;
  if (p.suggestions.email_template_revision && original && subject) return {channel:'email',destination,subject,body:original};
  const hasProof = /53%/.test(original) && /hundreds/i.test(original) && /billions/i.test(original);
  if (hasProof && subject && /15[ -]minute/i.test(original) && !/20[ -]minute|\[[^\]]+\]|https?:\/\/|\bguarantee(?:d|s)?\b/i.test(original) &&
      !/^which .+\?$/i.test(subject)) {
    const body = foundingEmail(original);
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
  const signal = e?.opportunity ? 'I came across ' + firm + '’s public information about how your team works and wanted to explore an opportunity to reclaim valuable time.' : role ? 'I came across ' + firm + '’s ' + role + ' opening and saw an opportunity to help your team reclaim valuable time.' :
    'I wanted to explore whether Level Up Solutions could help ' + firm + ' reclaim valuable time.';
  const vision = 'Imagine if your team could spend less time ' + angle.task + ' — and more time ' + angle.gain + '.';
  return { channel:'email', destination, subject: angle.subject,
    body: [intro, signal, vision,
      proof, offer,
      'Would you be open to a brief, 15-minute conversation next week to explore what this could look like for ' + firm + '?',
      'Best,\nMalik Murray\nFounder | Level Up Solutions\n' + sender, optOut].join('\n\n') };
}
