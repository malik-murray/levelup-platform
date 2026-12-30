/** @jest-environment node */
import {NextRequest} from 'next/server';
import {POST} from './route';
import {getAuthenticatedUser,getServiceRoleSupabase} from '@/lib/auth/getAuthenticatedUser';
jest.mock('@/lib/auth/getAuthenticatedUser',()=>({getAuthenticatedUser:jest.fn(),getServiceRoleSupabase:jest.fn()}));
const auth=getAuthenticatedUser as jest.Mock;
const service=getServiceRoleSupabase as jest.Mock;
const rpc=jest.fn();
const owner='00000000-0000-4000-8000-000000000001';
function request(payload:unknown,origin='https://example.test'){
  return new NextRequest('https://example.test/api/levelupos/sales/shared-email',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)});
}
beforeEach(()=>{jest.clearAllMocks();auth.mockResolvedValue({user:{id:owner}});service.mockReturnValue({rpc});rpc.mockResolvedValue({data:{changed:3}});});
test('unauthenticated, cross-origin and unpreviewed apply cannot call privileged RPC',async()=>{
  auth.mockResolvedValueOnce(null);
  expect((await POST(request({action:'preview',template:{}}))).status).toBe(401);
  expect((await POST(request({action:'preview',template:{}},'https://other.test'))).status).toBe(403);
  expect((await POST(request({action:'apply',template:{}}))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
test('RPC binds authenticated owner and confirmed snapshot, never request-supplied owner',async()=>{
  const token='b'.repeat(32);
  expect((await POST(request({action:'apply',owner:'other',template:{proof:'Fixture'},token}))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('levelupos_sales_shared_email',{p_owner:owner,p_template:{proof:'Fixture'},p_expected_token:token});
});
test('changed snapshot returns conflict requiring new preview',async()=>{
  rpc.mockResolvedValueOnce({error:{code:'40001'}});
  expect((await POST(request({action:'apply',template:{},token:'b'.repeat(32)}))).status).toBe(409);
});
