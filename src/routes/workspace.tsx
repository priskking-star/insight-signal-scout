import { createFileRoute, redirect, Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { ClipboardPaste, Upload, Sparkles, Eraser, Copy, Bookmark, BookmarkCheck, Loader2, FileText, Trash2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/veritas/app-shell';
import { getMe } from '@/lib/auth.functions';
import { listConversations, getConversation, toggleSaved, deleteConversation, getUsageToday } from '@/lib/account.functions';
import { pageHead } from '@/lib/head';

type Msg = { id: string; role: string; content: string; saved: boolean };

export const Route = createFileRoute('/workspace')({
  validateSearch: z.object({ c: z.string().optional() }),
  head: () => pageHead('Workspace', 'Analyze content and ask questions with Veritas AI.'),
  beforeLoad: async () => { const user = await getMe(); if (!user) throw redirect({ to: '/login' }); return { user }; },
  component: Workspace,
});

function Workspace() {
  const { user } = Route.useRouteContext();
  const { c } = Route.useSearch();
  const nav = useNavigate({ from: '/workspace' });
  const qc = useQueryClient();
  const fetchList = useServerFn(listConversations), fetchConv = useServerFn(getConversation), save = useServerFn(toggleSaved), del = useServerFn(deleteConversation), usageFn = useServerFn(getUsageToday);
  const list = useQuery(queryOptions({ queryKey: ['conversations'], queryFn: () => fetchList() }));
  const usage = useQuery({ queryKey: ['usage'], queryFn: () => usageFn() });
  const conv = useQuery({ queryKey: ['conversation', c], queryFn: () => fetchConv({ data: { id: c ?? '' } }), enabled: !!c });

  const [content, setContent] = useState(''); const [fileName, setFileName] = useState<string | null>(null);
  const [question, setQuestion] = useState(''); const [messages, setMessages] = useState<Msg[]>([]);
  const [streaming, setStreaming] = useState(false); const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null); const endRef = useRef<HTMLDivElement>(null);
  const loadedFor = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!c) { if (loadedFor.current) { setContent(''); setFileName(null); setMessages([]); } loadedFor.current = undefined; return; }
    if (conv.data && loadedFor.current !== c) { loadedFor.current = c; setContent(conv.data.content); setFileName(conv.data.file_name); setMessages(conv.data.messages); }
  }, [c, conv.data]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length]);

  const saveM = useMutation({ mutationFn: (v: { id: string; saved: boolean }) => save({ data: v }), onSuccess: (_r, v) => { setMessages(ms => ms.map(m => m.id === v.id ? { ...m, saved: v.saved } : m)); void qc.invalidateQueries({ queryKey: ['saved'] }); toast.success(v.saved ? 'Answer saved' : 'Removed from saved'); } });
  const delM = useMutation({ mutationFn: (id: string) => del({ data: { id } }), onSuccess: async (_r, id) => { await qc.invalidateQueries({ queryKey: ['conversations'] }); if (id === c) await nav({ search: {} }); toast.success('Conversation deleted'); } });

  async function paste() { try { const t = await navigator.clipboard.readText(); setContent(v => v ? v + '\n\n' + t : t); } catch { toast.error('Clipboard access was blocked. Paste with Ctrl/Cmd + V instead.'); } }
  async function upload(f: File) {
    setUploading(true);
    try { const fd = new FormData(); fd.append('file', f); const r = await fetch('/api/extract', { method: 'POST', body: fd }); const j = await r.json() as { text?: string; name?: string; error?: string; truncated?: boolean };
      if (!r.ok || !j.text) throw new Error(j.error ?? 'Upload failed'); setContent(j.text); setFileName(j.name ?? f.name); toast.success(j.truncated ? 'File loaded (truncated to fit)' : 'File loaded');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Upload failed'); } finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  function clearAll() { setContent(''); setFileName(null); setQuestion(''); setMessages([]); loadedFor.current = undefined; void nav({ search: {} }); }
  async function analyze() {
    const q = question.trim(); if (!q || streaming) return;
    setStreaming(true); setQuestion('');
    const tmpId = 'pending-' + Date.now();
    setMessages(ms => [...ms, { id: 'u-' + tmpId, role: 'user', content: q, saved: false }, { id: tmpId, role: 'assistant', content: '', saved: false }]);
    try {
      const r = await fetch('/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ conversationId: c ?? null, content, question: q, fileName }) });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})) as { error?: string }; throw new Error(j.error ?? 'Analysis failed'); }
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ''; let newId: string | null = null;
      for (;;) { const { done, value } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line) continue;
          const ev = JSON.parse(line) as { type: string; text?: string; conversationId?: string; messageId?: string | null; error?: string };
          if (ev.type === 'meta' && ev.conversationId) newId = ev.conversationId;
          if (ev.type === 'delta') setMessages(ms => ms.map(m => m.id === tmpId ? { ...m, content: m.content + (ev.text ?? '') } : m));
          if (ev.type === 'done' && ev.messageId) { const mid = ev.messageId; setMessages(ms => ms.map(m => m.id === tmpId ? { ...m, id: mid } : m)); }
          if (ev.type === 'error') toast.error(ev.error ?? 'Analysis failed');
        } }
      if (newId && newId !== c) { loadedFor.current = newId; await nav({ search: { c: newId } }); }
      void qc.invalidateQueries({ queryKey: ['conversations'] }); void qc.invalidateQueries({ queryKey: ['usage'] });
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Analysis failed'); setMessages(ms => ms.filter(m => m.id !== tmpId || m.content)); setQuestion(q); }
    finally { setStreaming(false); }
  }
  const lastAnswer = [...messages].reverse().find(m => m.role === 'assistant' && m.content);

  return <AppShell user={user}>
    <div className="ws">
      <section className="ws-history" aria-label="Conversation history">
        <div className="ws-h-title">History</div>
        {list.isLoading && <p className="muted-sm">Loading…</p>}
        {list.data?.length === 0 && <p className="muted-sm">No conversations yet.</p>}
        {list.data?.map(x => <div key={x.id} className={'ws-h-item' + (x.id === c ? ' active' : '')}>
          <Link to="/workspace" search={{ c: x.id }}><span>{x.title}</span><small>{new Date(x.updated_at).toLocaleDateString()}</small></Link>
          <button aria-label={`Delete ${x.title}`} className="icon-btn" onClick={() => { if (confirm('Delete this conversation?')) delM.mutate(x.id); }}><Trash2 size={13}/></button>
        </div>)}
      </section>
      <section className="ws-main">
        <header className="ws-head"><div><h1>Analysis workspace</h1><p>Paste or upload material, then ask a specific question.</p></div>
          {usage.data && <span className="usage-pill">{usage.data.used} / {usage.data.limit} today</span>}</header>
        <div className="ws-card">
          <div className="ws-card-head"><span><FileText size={14}/> Source material {fileName && <em>· {fileName}</em>}</span>
            <div className="ws-tools"><button className="btn btn-ghost btn-sm" onClick={paste}><ClipboardPaste size={14}/> Paste</button>
              <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? <Loader2 size={14} className="spin"/> : <Upload size={14}/>} Upload file</button>
              <input ref={fileRef} type="file" hidden aria-label="Upload file" accept=".pdf,.txt,.md,.csv,.json,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.cs,.go,.rb,.php,.html,.css,.sql,.xml,.yaml,.yml,.rs,.swift,.kt,.sh" onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }}/></div></div>
          <textarea aria-label="Source material" className="ws-content" value={content} onChange={e => setContent(e.target.value)} placeholder="Paste an article, document, code, research notes or any text… (optional)" maxLength={200000}/>
          <div className="ws-count">{content.length.toLocaleString()} / 200,000 characters · PDF and text files up to 5 MB</div>
        </div>
        <div className="ws-thread" aria-live="polite">
          {messages.length === 0 && <div className="ws-empty"><Sparkles size={20}/><p>Try: “What is the main argument in this content?”, “Summarize in 5 bullet points”, or “Explain this code step by step”.</p></div>}
          {messages.map(m => <div key={m.id} className={'msg msg-' + m.role}>
            {m.role === 'assistant' ? <><div className="msg-label"><Sparkles size={12}/> Veritas</div>
              <div className="msg-body">{m.content || <Loader2 size={15} className="spin"/>}</div>
              {m.content && !m.id.startsWith('pending-') && <div className="msg-actions">
                <button className="icon-btn" aria-label="Copy answer" onClick={() => { void navigator.clipboard.writeText(m.content); toast.success('Copied'); }}><Copy size={13}/></button>
                <button className="icon-btn" aria-label={m.saved ? 'Unsave answer' : 'Save answer'} onClick={() => saveM.mutate({ id: m.id, saved: !m.saved })}>{m.saved ? <BookmarkCheck size={13}/> : <Bookmark size={13}/>}</button></div>}</>
              : <div className="msg-body">{m.content}</div>}
          </div>)}
          <div ref={endRef}/>
        </div>
        <form className="ws-ask" onSubmit={e => { e.preventDefault(); void analyze(); }}>
          <input aria-label="Your question" value={question} onChange={e => setQuestion(e.target.value)} placeholder={messages.length ? 'Ask a follow-up question…' : 'What would you like to know?'} maxLength={4000}/>
          <div className="ws-ask-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}><Eraser size={14}/> Clear</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!lastAnswer} onClick={() => { if (lastAnswer) { void navigator.clipboard.writeText(lastAnswer.content); toast.success('Answer copied'); } }}><Copy size={14}/> Copy answer</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={streaming || !question.trim()}>{streaming ? <Loader2 size={14} className="spin"/> : <Sparkles size={14}/>} Analyze</button>
          </div>
        </form>
        <p className="ws-note"><ShieldCheck size={12}/> Answers separate what your material says from general knowledge. Verify important facts.</p>
      </section>
    </div>
  </AppShell>;
}
