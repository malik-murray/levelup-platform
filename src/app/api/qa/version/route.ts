// The repository is public. This endpoint exposes only the deployed commit, never environment values or account data.
export const dynamic = 'force-dynamic';
export function GET() {
  const sha=process.env.VERCEL_GIT_COMMIT_SHA;
  return Response.json({sha:sha && /^[a-f0-9]{40}$/.test(sha)?sha:null},
    {headers:{'Cache-Control':'no-store'}});
}
