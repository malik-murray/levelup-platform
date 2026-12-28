import {NextRequest,NextResponse} from 'next/server';
import {authorizeCronRequest} from '@/lib/cron/authorizeCronRequest';
import {getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
import {drainReviewNotifications} from '@/lib/finance/review-push';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
export async function GET(request:NextRequest){
 if(!authorizeCronRequest(request))return NextResponse.json({error:'Unauthorized'},{status:401});
 try{return NextResponse.json({notified:await drainReviewNotifications(getServiceRoleSupabase())});}catch{return NextResponse.json({error:'Review notifications unavailable'},{status:503});}
}
