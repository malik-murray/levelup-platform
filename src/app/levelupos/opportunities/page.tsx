import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import Opportunities from './Opportunities';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LevelUpOS | Opportunities' };

export default async function OpportunitiesPage() {
    if (!await getAuthenticatedUser()) redirect('/login');
    return <Opportunities />;
}
