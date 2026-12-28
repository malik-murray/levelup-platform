import { GET as gmailCallback } from '@/app/api/levelupos/gmail/callback/route';
// Preserve the callback already registered by the business in Google Cloud.
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=gmailCallback;
