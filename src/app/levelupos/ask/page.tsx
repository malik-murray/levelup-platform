import Inbox, { type Question } from './Inbox';
import { redirect } from 'next/navigation';
import { getAuthenticatedUser } from '@/lib/auth/getAuthenticatedUser';
import { resolveAccessTierForUser } from '@/lib/access/getUserAccess';
import { validScope } from '@/lib/levelupos/agent-context';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'LevelUpOS | Agent inbox' };
async function submitQuestion(form: FormData) {
  'use server';
  const auth = await getAuthenticatedUser();
  if (!auth) redirect('/login');
  if ((await resolveAccessTierForUser(auth.user, auth.supabase)) !== 'full') redirect('/upgrade');
  const scope = form.get('scope'),
    question = form.get('question');
  if (!validScope(scope) || typeof question !== 'string' || !question.trim() || question.trim().length > 1500)
    return 'invalid';
  const { count, error: countError } = await auth.supabase
    .from('levelupos_agent_questions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id)
    .eq('status', 'pending');
  if (countError || count === null) return 'save';
  if (count >= 20) return 'limit';
  const { error } = await auth.supabase
    .from('levelupos_agent_questions')
    .insert({ user_id: auth.user.id, scope, question: question.trim() });
  if (error) return 'save';
  return 'sent';
}
export default async function AskPage({ searchParams }: { searchParams: Promise<{ agent?: string; center?: string }> }) {
  const auth = await getAuthenticatedUser();
  if (!auth) redirect('/login');
  if ((await resolveAccessTierForUser(auth.user, auth.supabase)) !== 'full') redirect('/upgrade');
  const params = await searchParams;
  const scope = validScope(params.agent) ? params.agent : null;
  const { data, error } = await auth.supabase
    .from('levelupos_agent_questions')
    .select('id,scope,question,created_at,status,answer,answered_at,sources')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(50);
  const questions = (data ?? []) as Question[];
  return (
    <Inbox
      key={auth.user.id}
      owner={auth.user.id}
      selected={scope}
      inCenter={params.center === '1'}
      questions={questions}
      unavailable={!!error}
      submitAction={submitQuestion}
    />
  );
}
