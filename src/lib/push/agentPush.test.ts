import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { notifyDevice, validDevice } from './agentPush';
import { sendWebPushNotification, type WebPushSubscriptionJson } from './webPushServer';

jest.mock('./webPushServer', () => ({
  isWebPushConfigured: jest.fn(() => true),
  sendWebPushNotification: jest.fn(async () => ({ ok: true })),
}));
const send = jest.mocked(sendWebPushNotification);
const subscription: WebPushSubscriptionJson = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic-qa-only',
  keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) },
};
beforeEach(() => jest.clearAllMocks());

test('cost alert sends only a private generic notice and opens the cost page through the actual service worker', async () => {
  expect(validDevice(subscription)).toBe(true);
  await expect(notifyDevice(subscription, 'cost')).resolves.toEqual({ ok: true });
  expect(send).toHaveBeenCalledTimes(1);
  const payload = send.mock.calls[0][1];
  expect(payload).toEqual({
    title: 'LevelUp · Cost & Usage', body: 'New cost report or API spending alert. Open to review.',
    data: { kind: 'agent', scope: 'cost', url: '/levelupos/performance?days=1' },
  });
  type WorkerEvent = {
    data?: { json: () => unknown };
    notification?: { close: () => void; data: unknown };
    waitUntil: (work: Promise<unknown>) => void;
  };
  const handlers: Record<string, (event: WorkerEvent) => void> = {};
  const showNotification = jest.fn(async (_title: string, _options: { data?: unknown }) => {});
  const openWindow = jest.fn(async (_url: string) => {});
  const clients = { matchAll: async () => [], openWindow };
  const self = { addEventListener: (name: string, fn: (event: WorkerEvent) => void) => { handlers[name] = fn; }, registration: { showNotification }, clients };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, clients });
  let work: Promise<unknown> | undefined;
  handlers.push({ data: { json: () => payload }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  expect(showNotification).toHaveBeenCalledWith(payload.title, expect.objectContaining({
    body: payload.body, tag: 'levelup-agent-cost', data: expect.objectContaining({ url: '/levelupos/performance?days=1' }), actions: [],
  }));
  const close = jest.fn();
  handlers.notificationclick({ notification: { close, data: showNotification.mock.calls[0][1].data }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  expect(close).toHaveBeenCalledTimes(1);
  expect(openWindow).toHaveBeenCalledWith('/levelupos/performance?days=1');
});

test('invalid provider endpoints and invalid scope never reach the push service', async () => {
  await expect(notifyDevice({ ...subscription, endpoint: 'https://example.invalid/qa' }, 'cost')).resolves.toEqual({ ok: false, statusCode: 410 });
  await expect(notifyDevice(subscription, 'unknown-scope')).resolves.toEqual({ ok: false, statusCode: 410 });
  expect(send).not.toHaveBeenCalled();
});

test('push-service rejection is preserved for the retry worker', async () => {
  send.mockResolvedValueOnce({ ok: false, statusCode: 429, error: 'synthetic throttling' });
  await expect(notifyDevice(subscription, 'cost')).resolves.toEqual({ ok: false, statusCode: 429, error: 'synthetic throttling' });
});

test('daily and unexpected cost notices are distinct but hide financial amounts',async()=>{
 await notifyDevice(subscription,'cost','cost:daily:2026-12-30');
 await notifyDevice(subscription,'cost','cost:unexpected:2026-12-30:sales');
 expect(send.mock.calls[0][1].body).toBe('Your 9 PM cost report is ready. Open to review.');
 expect(send.mock.calls[1][1].body).toBe('Unexpected API spending detected. Open to review.');
});
