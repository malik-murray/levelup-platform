/** @jest-environment node */
import { assertServiceRoleEnvironment, PREVIEW_SUPABASE_HOST, PRODUCTION_SUPABASE_HOST } from './previewIsolation';

const preview = {
    VERCEL_ENV: 'preview',
    NEXT_PUBLIC_SUPABASE_URL: `https://${PREVIEW_SUPABASE_HOST}`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-fixture',
    SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
};

test('preview accepts only the isolated QA project and a distinct service role', () => {
    expect(assertServiceRoleEnvironment(preview).host).toBe(PREVIEW_SUPABASE_HOST);
    expect(() => assertServiceRoleEnvironment({
        ...preview,
        NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_HOST}`,
    })).toThrow(/production/);
    expect(() => assertServiceRoleEnvironment({
        ...preview,
        SUPABASE_SERVICE_ROLE_KEY: preview.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    })).toThrow(/anon/);
    expect(() => assertServiceRoleEnvironment({
        ...preview,
        NEXT_PUBLIC_SUPABASE_URL: 'https://otherproject.supabase.co',
    })).toThrow(/isolated QA/);
});

test('production and local environments keep existing credential loading', () => {
    expect(assertServiceRoleEnvironment({
        VERCEL_ENV: 'production',
        NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_HOST}`,
        SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
    }).host).toBe(PRODUCTION_SUPABASE_HOST);
    expect(() => assertServiceRoleEnvironment({})).toThrow(/Missing/);
});
