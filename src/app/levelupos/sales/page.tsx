import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import SalesCommandCenter from './SalesCommandCenter';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LevelUpOS | Sales Command Center' };

export default async function SalesPage() {
    if (!await getAuthenticatedUser()) redirect('/login');
    return <SalesCommandCenter />;
}
