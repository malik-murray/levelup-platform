import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import CalendarPanel from './CalendarPanel';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Calendar'};
export default async function CalendarPage(){
 const auth=await getAuthenticatedUser();if(!auth)redirect('/login');if(await resolveAccessTierForUser(auth.user,auth.supabase)!=='full')redirect('/upgrade?app=levelupos');
 return <main className="mx-auto max-w-5xl space-y-5 px-4 pb-28 pt-6 sm:px-6"><nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/dashboard">← Dashboard</Link><Link href="/levelupos/chief-of-staff">Chief of Staff</Link><Link href="/levelupos/ask">Agent inbox</Link></nav><CalendarPanel/></main>;
}
