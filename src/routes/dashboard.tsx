import { createFileRoute, redirect, Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { Plus, MessageSquare, Bookmark, ShieldCheck, Settings, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/veritas/app-shell';
import { getMe } from '@/lib/auth.functions';
import { listConversations, listSaved, getUsageToday } from '@/lib/account.functions';
import { formatIntl } from '@/lib/phone';
import { pageHead } from '@/lib/head';

export const Route = createFileRoute('/dashboard')({
  head: () => pageHead('Dashboard', 'Your Veritas AI account, conversations and saved answers.'),
  beforeLoad: async () => { const user = await getMe(); if (!user) throw redirect({ to: '/login' }); return { user }; },
  component: Dashboard,
});

function Dashboard() {
  const { user } = Route.useRouteContext();
  const lf = useServerFn(listConversations), sf = useServerFn(listSaved), uf = useServerFn(getUsageToday);
  const convs = useQuery({ queryKey: ['conversations'], queryFn: () => lf() });
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => sf() });
  const usage = useQuery({ queryKey: ['usage'], queryFn: () => uf() });
  return <AppShell user={user}>
    <div className="page">
      <header className="page-head"><div><h1>Welcome{user.display_name ? `, ${user.display_name}` : ''}</h1><p>Your private analysis hub.</p></div>
        <Link to="/workspace" search={{}} className="btn btn-primary"><Plus size={16}/> New analysis</Link></header>
      <div className="stat-grid">
        <div className="stat"><span>Verified phone</span><strong>{formatIntl(user.phone_e164)}</strong><small><ShieldCheck size={12}/> Verified by SMS</small></div>
        <div className="stat"><span>Conversations</span><strong>{convs.data?.length ?? '—'}</strong><small>Only visible to you</small></div>
        <div className="stat"><span>Analyses today</span><strong>{usage.data ? `${usage.data.used} / ${usage.data.limit}` : '—'}</strong><small>Rolling 24 hours</small></div>
        <div className="stat"><span>Member since</span><strong>{new Date(user.created_at).toLocaleDateString()}</strong><small><Link to="/settings"><Settings size={12}/> Account settings</Link></small></div>
      </div>
      <div className="two-col">
        <section className="panel"><h2><MessageSquare size={15}/> Recent conversations</h2>
          {convs.data?.length === 0 && <p className="muted-sm">No conversations yet. Start your first analysis.</p>}
          {convs.data?.slice(0, 8).map(x => <Link key={x.id} to="/workspace" search={{ c: x.id }} className="row-link"><span>{x.title}</span><small>{new Date(x.updated_at).toLocaleString()}</small><ArrowRight size={13}/></Link>)}
        </section>
        <section className="panel" id="saved"><h2><Bookmark size={15}/> Saved responses</h2>
          {saved.data?.length === 0 && <p className="muted-sm">Save useful answers from the workspace to find them here.</p>}
          {saved.data?.map(s => <Link key={s.id} to="/workspace" search={{ c: s.conversation_id }} className="saved-item"><strong>{s.title}</strong><p>{s.content.slice(0, 220)}{s.content.length > 220 ? '…' : ''}</p></Link>)}
        </section>
      </div>
    </div>
  </AppShell>;
}
