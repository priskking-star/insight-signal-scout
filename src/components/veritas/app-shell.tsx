import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { LayoutDashboard, ScanText, Settings, ShieldAlert, LogOut, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Brand } from './brand';
import { logout } from '@/lib/auth.functions';
import { formatIntl } from '@/lib/phone';

export type ShellUser = { phone_e164: string; display_name: string | null; is_admin: boolean };

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const out = useServerFn(logout); const nav = useNavigate(); const router = useRouter();
  const m = useMutation({ mutationFn: () => out(), onSuccess: async () => { await router.invalidate(); await nav({ to: '/' }); } });
  return <div className="app-shell">
    <aside className="app-side">
      <Brand />
      <Link to="/workspace" search={{}} className="btn btn-primary app-new"><Plus size={15}/> New analysis</Link>
      <nav className="app-nav">
        <Link to="/workspace" search={{}} activeProps={{ className: 'active' }} activeOptions={{ includeSearch: false }}><ScanText size={15}/> Workspace</Link>
        <Link to="/dashboard" activeProps={{ className: 'active' }}><LayoutDashboard size={15}/> Dashboard</Link>
        <Link to="/settings" activeProps={{ className: 'active' }}><Settings size={15}/> Settings</Link>
        {user.is_admin && <Link to="/admin" activeProps={{ className: 'active' }}><ShieldAlert size={15}/> Admin</Link>}
      </nav>
      <div className="app-user">
        <div className="app-avatar">{(user.display_name ?? 'V').slice(0, 1).toUpperCase()}</div>
        <div className="app-user-text"><strong>{user.display_name ?? 'Your account'}</strong><span>{formatIntl(user.phone_e164)}</span></div>
        <button aria-label="Log out" className="icon-btn" onClick={() => m.mutate()} disabled={m.isPending}><LogOut size={15}/></button>
      </div>
    </aside>
    <main className="app-main">{children}</main>
  </div>;
}
