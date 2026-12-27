import { canApprove, editDraft, exportPacket, parseReport, startDraft, type Opportunity } from './review';

const item: Opportunity = {
    id: 'sample', category: 'prospects', rank: 2, title: 'Sample', fit: 'Strong',
    outlook: 'Unknown', reason: 'Sample signal', blocker: 'Confirm callback owner',
    source: 'https://example.com', recipient: 'Operations team', channel: 'Email',
};

test('imports in rank order and preserves the demo flag', () => {
    const result = parseReport(JSON.stringify({ demo: true, items: [item, { ...item, id: 'first', rank: 1 }] }));
    expect(result.items.map(i => i.id)).toEqual(['first', 'sample']);
    expect(result.demo).toBe(true);
});

test('rejects duplicate IDs and unsafe source links', () => {
    expect(() => parseReport(JSON.stringify({ items: [item, item] }))).toThrow('Item IDs must be unique');
    expect(() => parseReport(JSON.stringify({ items: [{ ...item, source: 'javascript:alert(1)' }] }))).toThrow();
});

test('drafts start unapproved, placeholders block approval, and edits invalidate it', () => {
    const draft = startDraft(item);
    expect(draft.approved).toBe(false);
    expect(canApprove(draft)).toBe(false);
    const completed = editDraft(draft, { body: 'Can we compare your callback and intake process?' });
    expect(canApprove(completed)).toBe(true);
    const approved = { ...completed, approved: true };
    expect(exportPacket(item, approved)).toContain('Approved in workspace (not sent or submitted)');
    for (const change of [{ body: 'New message' }, { destination: 'Another team' }, { channel: 'LinkedIn' }, { attachments: 'overview.pdf' }]) {
        expect(editDraft(approved, change).approved).toBe(false);
    }
});
