/** Push notifications are optional; browser policies can reject registration or updates. */
export async function registerOptionalServiceWorker(container: Pick<ServiceWorkerContainer, 'register'>): Promise<void> {
    try {
        const registration = await container.register('/sw.js');
        await registration.update();
    } catch {
        // The app remains usable when service workers are blocked or unavailable.
        // An installed worker can still be updated by the browser on a later visit.
    }
}
