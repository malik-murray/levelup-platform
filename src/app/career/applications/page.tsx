import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import {readCareerWatch} from '@/lib/levelupos/career-watch-server';
import Tracker from './Tracker';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Career Applications'};
export default async function Page({searchParams}:{searchParams:Promise<{job?:string}>}){
 const a=await getAuthenticatedUser();if(!a)redirect('/login');if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')redirect('/upgrade?app=career');
 const control=(await searchParams).job;let jobs:Awaited<ReturnType<typeof readCareerWatch>>['jobs']=[];
 try{jobs=(await readCareerWatch(a.supabase,a.user.id,100)).jobs;}catch{}
 // Pre-fill only trusted data from the signed-in owner's saved job watch.
 const selected=jobs.find(j=>j.control===control);
 return <main className="mx-auto max-w-5xl space-y-5 px-4 pb-28 pt-6 text-slate-900 dark:text-slate-100 sm:px-6"><nav className="flex flex-wrap gap-4 text-sm font-medium"><Link href="/career">← Career agent</Link><Link href="/dashboard">Dashboard</Link><Link href="/levelupos/chief-of-staff">Chief of Staff</Link></nav><Tracker initialJob={selected?{title:selected.title,agency:selected.agency,announcement:selected.announcement,usajobs_id:selected.control}:null}/></main>;
}
