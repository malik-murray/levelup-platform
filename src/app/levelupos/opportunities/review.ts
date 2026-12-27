import { z } from 'zod';

export const categories = [
    ['benefits', 'Personal benefits'],
    ['automation', 'Automation funding'],
    ['hardware', 'Glasses funding'],
    ['education', 'School & training'],
    ['other', 'Other funds'],
    ['prospects', 'Potential clients'],
] as const;

const text = z.string().trim().min(1);
const httpsUrl = z.url().refine(url => url.startsWith('https://'), 'Use an HTTPS source URL');

const opportunity = z.object({
    id: text.max(64).regex(/^[a-zA-Z0-9_-]+$/),
    category: z.enum(['benefits', 'automation', 'hardware', 'education', 'other', 'prospects']),
    rank: z.number().int().min(1),
    title: text.max(160),
    fit: text.max(120),
    outlook: text.max(200),
    reason: text.max(1200),
    blocker: text.max(450),
    source: httpsUrl.max(1500),
    recipient: text.max(260).optional(),
    channel: text.max(80).optional(),
    deadline: text.max(100).optional(),
});

export type Opportunity = z.infer<typeof opportunity>;
export type Draft = { body: string; destination: string; channel: string; attachments: string; approved: boolean };

const report = z.object({ items: z.array(opportunity).max(50), demo: z.boolean().default(false) })
    .refine(({ items }) => new Set(items.map(item => item.id)).size === items.length, 'Item IDs must be unique');

export function parseReport(input: string): { items: Opportunity[]; demo: boolean } {
    if (input.length > 150000) throw new Error('Report is too large.');
    const parsed = report.safeParse(JSON.parse(input));
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || 'Invalid report.');
    return { ...parsed.data, items: parsed.data.items.sort((a, b) => a.rank - b.rank) };
}

export function startDraft(item: Opportunity): Draft {
    return {
        body: item.category === 'prospects'
            ? `Hi [name],\n\n[Briefly reference the verified public signal and ask about one workflow.]\n\n[Suggest a short walkthrough if relevant.]\n\n[Signature]`
            : `Opportunity: ${item.title}\nSource: ${item.source}\n\n[Paste the sponsor’s exact application questions and complete allowed fields.]\n\nConfirm before applying: ${item.blocker}`,
        destination: item.recipient ?? '',
        channel: item.channel ?? '',
        attachments: '',
        approved: false,
    };
}

export function editDraft(draft: Draft, patch: Partial<Omit<Draft, 'approved'>>): Draft {
    return { ...draft, ...patch, approved: false };
}

export function canApprove(draft: Draft): boolean {
    return Boolean(draft.body.trim() && draft.destination.trim() && draft.channel.trim()
        && !/\[[^\]\n]+\]/.test(draft.body));
}

export function exportPacket(item: Opportunity, draft: Draft): string {
    return [
        item.title, `Source: ${item.source}`, `Destination: ${draft.destination || 'Not set'}`,
        `Channel: ${draft.channel || 'Not set'}`, `Attachments: ${draft.attachments || 'None listed'}`,
        `Review: ${draft.approved && canApprove(draft) ? 'Approved in workspace' : 'Not approved'} (not sent or submitted)`,
        '', draft.body,
    ].join('\n');
}
