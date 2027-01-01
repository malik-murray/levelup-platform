import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import ReviewPanel from './ReviewPanel';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Transaction Review'};
export default async function Page(){
 const a=await getAuthenticatedUser();if(!a)redirect('/login');if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')redirect('/upgrade?app=finance');
 return <section className="mx-auto max-w-4xl space-y-4 py-2 pb-12 text-slate-900 dark:text-slate-100"><Link href="/finance/transactions" className="inline-flex min-h-11 items-center text-sm font-medium">← Transaction ledger</Link><ReviewPanel/></section>;
}
