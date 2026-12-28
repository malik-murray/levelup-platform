import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import ReviewPanel from './ReviewPanel';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Transaction Review'};
export default async function Page(){
 const a=await getAuthenticatedUser();if(!a)redirect('/login');if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')redirect('/upgrade?app=finance');
 return <main className="mx-auto max-w-4xl space-y-4 px-4 pb-28 pt-6 text-slate-900 dark:text-slate-100 sm:px-6"><nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard">← Dashboard</Link><Link href="/finance/agent">Finance agent</Link><Link href="/finance/transactions">Transaction ledger</Link></nav><ReviewPanel/></main>;
}
