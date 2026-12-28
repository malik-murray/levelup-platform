import {redirect} from 'next/navigation';
import {getAuthenticatedUser} from '@/lib/auth/getAuthenticatedUser';
import {resolveAccessTierForUser} from '@/lib/access/getUserAccess';
import BusinessPanel from './BusinessPanel';
export const dynamic='force-dynamic';
export const metadata={title:'LevelUpOS | Business Command Center'};
export default async function BusinessPage(){const a=await getAuthenticatedUser();if(!a)redirect('/login');if(await resolveAccessTierForUser(a.user,a.supabase)!=='full')redirect('/upgrade?app=levelupos');return <BusinessPanel/>;}
