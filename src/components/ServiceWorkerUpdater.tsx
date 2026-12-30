'use client';

import { useEffect } from 'react';
import { registerOptionalServiceWorker } from '@/lib/serviceWorkerRegistration';

/** Ensures users get the latest push notification handler (category action buttons). */
export function ServiceWorkerUpdater() {
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        void registerOptionalServiceWorker(navigator.serviceWorker);
    }, []);
    return null;
}
