import { createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { Brand } from '@/components/veritas/brand';
import { getMe, logout } from '@/lib/auth.functions';
import { formatIntl } from '@/lib/phone';
import { pageHead } from '@/lib/head';
export const Route = createFileRoute('/dashboard')({
  head: () => pageHead('Dashboard', 'Your Veritas AI account.'),
  beforeLoad: async () => { const user = await getMe(); if (!user) throw redirect({ to: '/login' }); return { user }; },
  component: Dashboard,
});
function Dashboard() {
  const { user } = Route.useRouteContext();
  const out = useServerFn(logout); const nav = useNavigate(); const router = useRouter();
  const m = useMutation({ mutationFn: () => out(), onSuccess: async () => { await router.invalidate(); await nav({ to: '/' }); } });
  return <main className="legal-page"><Brand /><h1>Welcome{user.display_name ? `, ${user.display_name}` : ''}</h1><p>Verified phone: {formatIntl(user.phone_e164)}</p><p>The analysis workspace is not finished yet.</p><button className="btn btn-ghost" onClick={() => m.mutate()} disabled={m.isPending}>Log out</button></main>;
}
