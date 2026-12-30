'use client';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

// Wait until React has hydrated the specific form before accepting an action.
// A hidden action value in each form is stable for both native and React submits.
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function DevelopmentSubmit({ children, className }: { children: ReactNode; className: string }) {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const { pending } = useFormStatus();
  return <button type="submit" disabled={!hydrated || pending} aria-busy={pending} className={className + ' disabled:opacity-50 disabled:cursor-not-allowed'}>{children}</button>;
}

