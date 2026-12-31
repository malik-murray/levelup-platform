import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import ChiefPanel from './ChiefPanel';
import WorkRegistryPanel from '@/components/WorkRegistryPanel';
import DevelopmentPage from '../development/page';
import AskPage from '../ask/page';
import SalesPage from '../sales/page';

export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Agent Command Center'};
const tabs=[['overview','Overview'],['work','Work & approvals'],['inbox','Inbox'],['sales','Sales']] as const;
export default async function ChiefPage({searchParams}:{searchParams:Promise<{view?:string;result?:string;agent?:string;queue?:string}>}){
 const auth=await getAuthenticatedUser();if(!auth)redirect('/login');
 if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
 const params=await searchParams;
 const view=tabs.some(([key])=>key===params.view)?params.view:'overview';
 return <>
  <header className="mx-auto max-w-7xl space-y-4 px-4 pt-6 sm:px-6">
   <Link href="/levelupos" className="text-sm font-medium text-amber-700 dark:text-amber-300">‹ LevelUpOS</Link>
   <h1 className="text-2xl font-bold sm:text-3xl">Agent Command Center</h1>
   <nav aria-label="Agent Command Center views" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {tabs.map(([key,label])=><Link key={key} href={'/levelupos/chief-of-staff?view='+key} prefetch={false} aria-current={view===key?'page':undefined} className={'flex min-h-11 items-center justify-center rounded-xl border px-3 py-2 text-center text-sm font-semibold '+(view===key?'border-amber-400 bg-amber-400 text-black':'border-slate-400/40 hover:border-amber-400')}>{label}</Link>)}
   </nav>
   <p className="text-xs text-slate-500">Existing agent schedules, permissions and approval requirements remain unchanged.</p>
  </header>
  {view==='work'?<DevelopmentPage searchParams={Promise.resolve({result:params.result,center:'1'})}/>:view==='inbox'?<AskPage searchParams={Promise.resolve({agent:params.agent,center:'1'})}/>:view==='sales'?<SalesPage searchParams={Promise.resolve({queue:params.queue})}/>:<main className="mx-auto max-w-5xl space-y-4 px-4 pb-28 pt-6 sm:px-6"><ChiefPanel/><WorkRegistryPanel db={auth.supabase} userId={auth.user.id} compact/><Link href="/levelupos/context" className="inline-flex min-h-11 items-center text-sm underline">Agent context</Link></main>}
 </>;
}
