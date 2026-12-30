const assert = require('node:assert/strict');
const routes = Object.freeze([
  '/dashboard', '/levelupos', '/levelupos/sales', '/todo', '/habit',
  '/habit/weekly-plan', '/goals', '/trends', '/career', '/finance',
  '/fitness', '/home-search', '/markets', '/newsfeed', '/sports-betting', '/settings',
]);
// Use the same screen registry as the in-app Design & UX Agent.
const {screens} = require('../src/components/designAudit.ts');
const designRoutes = Object.freeze(Object.keys(screens));
const expandedRoutes = Object.freeze([...new Set([...routes,...designRoutes])]);
function origin(value, label, local = false) {
  assert(value, label + ' is required');
  let u;
  try { u = new URL(value); } catch { throw Error(label + ' must be an origin'); }
  assert(u.protocol === 'https:' || (local && u.protocol === 'http:' && u.hostname === '127.0.0.1'), label + ' requires HTTPS');
  assert(!u.username && !u.password && u.pathname === '/' && !u.search && !u.hash, label + ' must be an origin without credentials, path or query');
  return u.origin;
}
function config(env) {
  const mode = env.QA_MODE;
  assert(['preview', 'production-public', 'fixture'].includes(mode), 'Set QA_MODE to preview or production-public');
  const fixture = mode === 'fixture';
  assert(!fixture || env.CI !== 'true', 'Fixture mode is local only');
  const production = origin(env.QA_PRODUCTION_ORIGIN, 'QA_PRODUCTION_ORIGIN', fixture);
  const app = mode === 'production-public' ? production : origin(env.QA_PREVIEW_ORIGIN, 'QA_PREVIEW_ORIGIN', fixture);
  if (mode !== 'production-public') {
    assert(app !== production, 'Preview and production must differ');
    const db = origin(env.QA_PREVIEW_SUPABASE_ORIGIN, 'QA_PREVIEW_SUPABASE_ORIGIN', fixture);
    const prodDb = origin(env.QA_PRODUCTION_SUPABASE_ORIGIN, 'QA_PRODUCTION_SUPABASE_ORIGIN', fixture);
    assert(db !== prodDb && db !== app && db !== production, 'Preview must use a separate database origin');
    assert(env.QA_TEST_EMAIL && env.QA_TEST_PASSWORD && /^[0-9a-f-]{36}$/i.test(env.QA_TEST_USER_ID || ''), 'Dedicated preview user credentials and ID required');
    assert(env.QA_SYNTHETIC_DATA === 'true', 'Confirm the preview account contains only synthetic data');
    return {mode, app, production, db, email:env.QA_TEST_EMAIL, password:env.QA_TEST_PASSWORD, userId:env.QA_TEST_USER_ID, vercel:env.QA_VERCEL_SECRET, screenshots:env.QA_SCREENSHOTS === 'true'};
  }
  assert(!env.QA_TEST_EMAIL && !env.QA_TEST_PASSWORD && !env.QA_VERCEL_SECRET && !env.QA_TEST_USER_ID && env.QA_SCREENSHOTS !== 'true', 'Production smoke must be anonymous, with no secrets or screenshots');
  return {mode, app, production, screenshots:false};
}
function permit(cfg, raw, method) {
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (u.origin === cfg.app) {
    if (!['GET','HEAD'].includes(method)) return false;
    // Never invoke cron, auth callbacks, or unfamiliar API endpoints in public production.
    if (cfg.mode === 'production-public' && u.pathname.startsWith('/api/')) return false;
    if (/^\/(?:api\/(?:cron|plaid|stripe|webhooks?)|auth)(?:\/|$)/i.test(u.pathname)) return false;
    return true;
  }
  if (cfg.mode !== 'production-public' && u.origin === cfg.db) {
    if (['POST','OPTIONS'].includes(method) && u.pathname === '/auth/v1/token') {
      return ['password','refresh_token'].includes(u.searchParams.get('grant_type'));
    }
    return ['GET','HEAD','OPTIONS'].includes(method) &&
      (/^\/(?:rest\/v1|storage\/v1|auth\/v1\/user)(?:\/|$)/.test(u.pathname)) &&
      !u.pathname.startsWith('/rest/v1/rpc/');
  }
  return false;
}
module.exports = {routes, designRoutes, expandedRoutes, config, permit};

