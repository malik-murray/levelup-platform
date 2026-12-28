'use client';
import { useState, useEffect } from 'react';
import { notificationRequest } from './updates';

export default function PushControl({ owner }: { owner: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  useEffect(() => {
    let active = true;
    async function check() {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
        throw Error('On iPhone, add LevelUp to your Home Screen in Safari, then open it there.');
      const reg = await navigator.serviceWorker.register('/sw.js');
      const subscription = await reg.pushManager.getSubscription();
      const data = await notificationRequest(owner, { action: 'status', subscription });
      if (active) setEnabled(data.enabled);
    }
    check()
      .catch((e) => {
        if (active) setNote(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [owner]);
  async function change(action: 'enable' | 'disable' | 'test') {
    setBusy(true);
    setNote('');
    try {
      if (!('Notification' in window) || !('PushManager' in window))
        throw Error('Use a browser with push support. On iPhone open the Home Screen app.');
      if (action === 'enable' && (await Notification.requestPermission()) !== 'granted')
        throw Error('Allow notifications in device settings to turn on push.');
      const reg = await navigator.serviceWorker.ready;
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription && action === 'enable') {
        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
        if (!key) throw Error('Push key unavailable.');
        subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      if (!subscription) {
        setEnabled(false);
        throw Error('Subscription expired. Enable push again.');
      }
      const result = await notificationRequest(owner, { action, subscription });
      setEnabled(result.enabled);
      setNote(
        action === 'test'
          ? 'Test accepted by the push service. Check this device.'
          : action === 'enable'
            ? 'New replies and reports will notify this device.'
            : 'Agent push off on this device.',
      );
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <footer>
      <div className="push-controls">
        <button disabled={busy} onClick={() => change(enabled ? 'disable' : 'enable')}>
          {enabled ? 'Turn off push' : 'Enable push'}
        </button>
        {enabled && (
          <button disabled={busy} onClick={() => change('test')}>
            Send test
          </button>
        )}
      </div>
      <span role="status">{note || 'Push is per device. Reads and mutes sync across devices.'}</span>
    </footer>
  );
}
