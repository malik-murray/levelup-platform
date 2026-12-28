import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {AGENT_SCOPES,CONTEXT_FIELDS,emptyContext,type AgentContext} from '@/lib/levelupos/agent-context';
import ContextEditor from './ContextEditor';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Agent Context'};
export default async function ContextPage(){
    const auth=await getAuthenticatedUser();
    if(!auth)redirect('/login');
    if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
    const {data,error}=await auth.supabase.from('levelupos_agent_context').select(CONTEXT_FIELDS).eq('user_id',auth.user.id);
    const rows=AGENT_SCOPES.map(scope=>((data??[]).find(r=>r.scope===scope) as AgentContext|undefined)??emptyContext(scope));
    return <main className="mx-auto min-h-dvh max-w-5xl px-4 py-6 sm:px-6 text-slate-900 dark:text-slate-100">
        <nav aria-label="Agent context navigation" className="mb-5 flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard" className="hover:underline">← Dashboard</Link><Link href="/levelupos/funding" className="hover:underline">Grants &amp; Funding</Link><Link href="/levelupos/contracts" className="hover:underline">Government Contracting</Link><Link href="/levelupos/context" className="hover:underline">Refresh suggestions</Link></nav>
        <h1 className="text-3xl font-bold">Agent Context</h1>
        <p className="mt-2 text-sm">Private, scope-limited goals and preferences. The scheduled agents read enabled notes before running. If relevant new conversation context is available, they can propose an update for your review.</p>
        <p className="mb-5 mt-2 text-sm text-slate-500 dark:text-slate-400">This is not a full ChatGPT chat-history sync. No raw conversations are imported. You can edit, clear or disable each profile. Suggestions never replace your saved notes until approved.</p>
        {error?<p role="status" className="rounded-xl border border-slate-500/35 p-4">Context unavailable. Refresh to retry.</p>:<ContextEditor initial={rows}/>}
    </main>;
}
