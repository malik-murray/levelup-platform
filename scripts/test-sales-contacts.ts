import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverContacts, officialPage } from '../src/lib/levelupos/sales-contacts';
import type { Prospect } from '../src/lib/levelupos/sales';

test('website lookup stays on the researched firm and only returns published options', async () => {
  const home = 'https://example.test/';
  const lead = {
    research_domain: 'example.test',
    research_evidence: {
      website: home,
      contact: { url: 'https://linkedin.com/in/test' },
    },
  } as Prospect;
  const requests: string[] = [];
  const contacts = await discoverContacts(lead, async (url) => {
    requests.push(url);
    return url === home
      ? '<script>admin@example.test</script><a href="/contact">Contact</a>'
      : 'hi@example.test privacy@example.test me@another.test <a href="mailto:hi@example.test">Mail</a>' +
          '<a href="https://linkedin.com/company/fixture">Company</a><a href="https://linkedin.com/share">Share</a>';
  });
  assert.deepEqual(requests, [home, home + 'contact']);
  assert.deepEqual(contacts.email, [{ destination: 'hi@example.test', source: home + 'contact' }]);
  assert.equal(contacts.linkedin[0].destination, 'https://linkedin.com/company/fixture');
  for (const value of [
    'http://example.test',
    'https://example.test@evil.test',
    'https://127.0.0.1',
    'https://example.test:444/',
  ])
    assert.equal(officialPage(value, 'example.test'), undefined);
});
