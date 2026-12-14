import { createFileRoute, redirect } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/veritas/app-shell';
import { getMe } from '@/lib/auth.functions';
import { adminOverview, adminSetStatus, adminSetLimit, adminSetSettings } from '@/lib/admin.functions';
import { formatIntl } from '@/lib/phone';
import { pageHead } from '@/lib/head';

export const Route = createFileRoute('/admin')({
  head: () => pageHead('Admin', 'Veritas AI administration.'),
  beforeLoad: async () => { const user = await getMe(); if (!user) throw redirect({ to: '/login' }); if (!user.is_admin) throw redirect({ to: '/dashboard' }); return { user }; },
  component: Admin,
});

function Admin() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const ov = useServerFn(adminOverview), st = useServerFn(adminSetStatus), lim = useServerFn(adminSetLimit), set = useServerFn(adminSetSettings);
  const q = useQuery({ queryKey: ['admin'], queryFn: () => ov() });
  const done = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const status = useMutation({ mutationFn: (v: { id: string; status: 'active' | 'suspended' }) => st({ data: v }), onSuccess: async () => { await done(); toast.success('Account updated'); } });
  const limit = useMutation({ mutationFn: (v: { id: string; limit: number }) => lim({ data: v }), onSuccess: async () => { await done(); toast.success('Limit updated'); } });
  const [defLimit, setDefLimit] = useState(50); const [open, setOpen] = useState(true);
  useEffect(() => { if (q.data) { setDefLimit(q.data.settings.default_daily_limit); setOpen(q.data.settings.registrations_open); } }, [q.data]);
  const settings = useMutation({ mutationFn: () => set({ data: { defaultDailyLimit: defLimit, registrationsOpen: open } }), onSuccess: async () => { await done(); toast.success('Settings saved'); } });
  const d = q.data;
  return <AppShell user={user}>
    <div className="page">
      <header className="page-head"><div><h1>Administration</h1><p>Accounts and usage metadata only. Conversation content is never shown here.</p></div></header>
      {!d ? <p className="muted-sm">Loading…</p> : <>
        <div className="stat-grid">
          <div className="stat"><span>Accounts</span><strong>{d.users.length}</strong><small>{d.otp.registrations} verified sign-ups (7d)</small></div>
          <div className="stat"><span>SMS codes sent (7d)</span><strong>{d.otp.sent}</strong><small>{d.otp.sent24h} in last 24h</small></div>
          <div className="stat"><span>Delivery</span><strong>{d.otp.verified} verified</strong><small>{d.otp.failed} failed sends</small></div>
          <div className="stat"><span>AI usage (7d)</span><strong>{d.ai.requests7d}</strong><small>{d.ai.tokens7d.toLocaleString()} tokens · {d.ai.requests24h} today</small></div>
        </div>
        <section className="panel"><h2>Platform settings</h2>
          <div className="settings-inline">
            <label className="field-label">Default daily limit<input type="number" min={0} max={10000} value={defLimit} onChange={e => setDefLimit(Number(e.target.value))}/></label>
            <label className="check-label"><input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)}/> Registrations open</label>
            <button className="btn btn-primary btn-sm" onClick={() => settings.mutate()} disabled={settings.isPending}>Save</button>
          </div></section>
        <section className="panel"><h2>Accounts</h2>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Phone</th><th>Name</th><th>Joined</th><th>Last login</th><th>AI (7d)</th><th>Daily limit</th><th>Status</th><th/></tr></thead>
            <tbody>{d.users.map(u => <tr key={u.id}>
              <td>{formatIntl(u.phone_e164)}</td><td>{u.display_name ?? '—'}</td><td>{new Date(u.created_at).toLocaleDateString()}</td>
              <td>{u.last_login_at ? new Date(u.last_login_at).toLocaleString() : '—'}</td><td>{u.requests7d}</td>
              <td><input aria-label={`Daily limit for ${u.phone_e164}`} className="limit-input" type="number" min={0} defaultValue={u.daily_limit} onBlur={e => { const n = Number(e.target.value); if (n !== u.daily_limit) limit.mutate({ id: u.id, limit: n }); }}/></td>
              <td><span className={'badge ' + (u.status === 'active' ? 'ok' : 'bad')}>{u.status}</span></td>
              <td>{u.id !== user.id && <button className="btn btn-ghost btn-sm" onClick={() => status.mutate({ id: u.id, status: u.status === 'active' ? 'suspended' : 'active' })}>{u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>}</td>
            </tr>)}</tbody></table></div></section>
        <section className="panel"><h2>Recent system errors</h2>
          {d.errors.length === 0 ? <p className="muted-sm">No errors recorded.</p> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Time</th><th>Source</th><th>Message</th></tr></thead>
            <tbody>{d.errors.map(e => <tr key={e.id}><td>{new Date(e.created_at).toLocaleString()}</td><td>{e.source}</td><td className="err-msg">{e.message}</td></tr>)}</tbody></table></div>}</section>
      </>}
    </div>
  </AppShell>;
}
