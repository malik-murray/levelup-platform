import GlobalTaskCapture from "@/components/tasks/GlobalTaskCapture";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthHashErrorHandler } from "@/components/AuthHashErrorHandler";
import { GlobalHomeButton } from "@/components/GlobalHomeButton";
import { ServiceWorkerUpdater } from "@/components/ServiceWorkerUpdater";
import { PlaidSyncPoller } from "@/components/PlaidSyncPoller";
import { PlaidWebhookBootstrap } from "@/components/PlaidWebhookBootstrap";

export const metadata: Metadata = {
    applicationName: "LevelUpOS",
    title: "LevelUpOS",
    description: "Your personal command center for agents, goals, and daily progress",
    manifest: "/manifest.json",
    icons: {
        icon: [{ url: "/brand/levelup-app-icon-192.png", sizes: "192x192", type: "image/png" }],
        apple: [{ url: "/brand/levelup-app-icon-512.png", sizes: "512x512", type: "image/png" }],
    },
    appleWebApp: {
        capable: true,
        statusBarStyle: "black-translucent",
        title: "LevelUpOS",
    },
};

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    userScalable: true,
};

export default function RootLayout({
                                       children,
                                   }: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" className="min-w-0 max-w-full overflow-x-clip" suppressHydrationWarning>
        <body className="min-w-0 max-w-full overflow-x-clip antialiased bg-white text-slate-900 dark:bg-black dark:text-white transition-colors">
        <ThemeProvider>
            <ServiceWorkerUpdater />
            <PlaidSyncPoller />
            <PlaidWebhookBootstrap />
            <AuthHashErrorHandler />
            <GlobalHomeButton />
            {children}
            <GlobalTaskCapture />
        </ThemeProvider>
        </body>
        </html>
    );
}
