import { createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/veritas/app-shell';
import { getMe } from '@/lib/auth.functions';
import { updateProfile, deleteAllHistory, logoutEverywhere, deleteAccount } from '@/lib/account.functions';
import { formatIntl } from '@/lib/phone';
import { pageHead } from '@/lib/head';

export const Route = createFileRoute('/settings')({
  head: () => pageHead('Account settings', 'Manage your Veritas AI profile, privacy and sessions.'),
  beforeLoad: async () => { const user = await getMe(); if (!user) throw redirect({ to: '/login' }); return { user }; },
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = Route.useRouteContext();
  const [name, setName] = useState(user.display_name ?? ''); const [confirmText, setConfirmText] = useState('');
  const router = useRouter(); const nav = useNavigate(); const qc = useQueryClient();
  const up = useServerFn(updateProfile), wipe = useServerFn(deleteAllHistory), outAll = useServerFn(logoutEverywhere), delAcc = useServerFn(deleteAccount);
  const profile = useMutation({ mutationFn: () => up({ data: { displayName: name } }), onSuccess: async () => { await router.invalidate(); toast.success('Profile updated'); } });
  const history = useMutation({ mutationFn: () => wipe(), onSuccess: async () => { await qc.invalidateQueries(); toast.success('All conversations deleted'); } });
  const sessions = useMutation({ mutationFn: () => outAll(), onSuccess: async () => { await router.invalidate(); await nav({ to: '/login' }); } });
  const account = useMutation({ mutationFn: () => delAcc({ data: { confirm: 'DELETE' } }), onSuccess: async () => { await router.invalidate(); await nav({ to: '/' }); } });
  return <AppShell user={user}>
    <div className="page narrow">
      <header className="page-head"><div><h1>Account settings</h1><p>Profile, privacy and security.</p></div></header>
      <section className="panel"><h2>Profile</h2>
        <form className="settings-form" onSubmit={e => { e.preventDefault(); profile.mutate(); }}>
          <label className="field-label">Display name<input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder="Optional"/></label>
          <div className="field-label">Verified phone number<div className="readonly">{formatIntl(user.phone_e164)} · {user.country_code}</div></div>
          <button className="btn btn-primary btn-sm" disabled={profile.isPending}>Save profile</button>
        </form></section>
      <section className="panel"><h2>Sessions</h2><p className="muted-sm">Sessions expire automatically after 7 days.</p>
        <button className="btn btn-ghost btn-sm" onClick={() => sessions.mutate()} disabled={sessions.isPending}>Log out of all devices</button></section>
      <section className="panel"><h2>Privacy</h2><p className="muted-sm">Uploaded files are processed in memory and not stored. Conversations stay until you delete them. Administrators cannot read your content.</p>
        <button className="btn btn-danger btn-sm" onClick={() => { if (confirm('Delete every conversation and saved answer?')) history.mutate(); }} disabled={history.isPending}>Delete all conversations</button></section>
      <section className="panel danger-zone"><h2>Delete account</h2><p className="muted-sm">Permanently deletes your account, conversations and saved answers. Type DELETE to confirm.</p>
        <div className="settings-inline"><input aria-label="Type DELETE to confirm" value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder="DELETE"/>
          <button className="btn btn-danger btn-sm" disabled={confirmText !== 'DELETE' || account.isPending} onClick={() => account.mutate()}>Delete account</button></div></section>
    </div>
  </AppShell>;
}
