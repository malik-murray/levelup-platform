import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import ChiefPanel from './ChiefPanel';
import WorkRegistryPanel from '@/components/WorkRegistryPanel';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Chief of Staff'};
export default async function ChiefPage(){
 const auth=await getAuthenticatedUser();if(!auth)redirect('/login');
 if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
 return <main className="mx-auto max-w-5xl space-y-4 px-4 pb-28 pt-6 sm:px-6"><nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard">← Dashboard</Link><Link href="/levelupos">LevelUpOS</Link><Link href="/levelupos/context">Agent context</Link><Link href="/levelupos/ask">Inbox</Link></nav><ChiefPanel/><WorkRegistryPanel db={auth.supabase} userId={auth.user.id} compact/></main>;
}
