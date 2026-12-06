import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, X } from 'lucide-react';
import { API_BASE } from '../lib/api';
import './campus-assistant.css';

type Turn = { role: 'user' | 'assistant'; content: string };
type Budget = { configured: boolean; usedCny: number; limitCny: number };
const suggestions = ['哪里可以预约研讨室？', '哪个食堂人少？', '校内小白怎么坐？'];

function formatReply(content: string) {
  return content.split(/(\*\*[^*\n]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part
  );
}

export function CampusAssistant({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [capped, setCapped] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);

  async function refresh(signal?: AbortSignal) {
    try {
      const res = await fetch(API_BASE + '/api/assistant/status', { signal, cache: 'no-store' });
      if (!res.ok) throw new Error();
      const status: Budget = await res.json();
      if (!signal?.aborted) setBudget(status);
    } catch {
      if (!signal?.aborted) setBudget(null);
    }
  }
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = window.setInterval(() => void refresh(controller.signal), 10_000);
    input.current?.focus();
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [open]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [history, waiting, open, error]);

  function close() { setOpen(false); launcher.current?.focus(); }
  async function send(e: FormEvent) {
    e.preventDefault();
    const question = draft.trim();
    if (!question || pending.current || capped || !budget?.configured) return;
    const next: Turn[] = [...history, { role: 'user', content: question }];
    const controller = new AbortController();
    pending.current = controller;
    setError(''); setWaiting(true);
    try {
      const res = await fetch(API_BASE + '/api/assistant/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
        body: JSON.stringify({ page, messages: next.slice(-7).map(m => ({ ...m, content: m.content.slice(0, 2400) })) }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 402) setCapped(true);
        throw new Error(data.error || '暂时无法回答，请稍后再试。');
      }
      setHistory([...next, { role: 'assistant', content: data.reply }]); setDraft('');
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '连接失败，请稍后再试。');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) { setWaiting(false); void refresh(); }
    }
  }
  const disabled = capped || !budget?.configured || budget.usedCny >= budget.limitCny;
  return (
    <div className="yuli-widget">
      {open && <section id="yuli-panel" role="dialog" aria-label="喻栗校园助手" className="yuli-panel"
        onKeyDown={e => { if (e.key === 'Escape') close(); }}>
        <header className="yuli-header">
          <img src="/yuli.png" alt="" width="46" height="46" />
          <div><strong>喻栗</strong><small>HustLife 校园助手</small></div>
          <button type="button" onClick={close} aria-label="关闭校园助手"><X size={19} /></button>
        </header>
        <div className="yuli-log" ref={log} role="log" aria-live="polite">
          {history.length === 0 && <div className="yuli-welcome">
            <p>想去哪里，或想了解哪项校园服务？</p>
            {suggestions.map(q => <button key={q} type="button" onClick={() => { setDraft(q); input.current?.focus(); }}>{q}</button>)}
          </div>}
          {history.map((m, i) => <p key={i} className={'yuli-message ' + m.role}><b>{m.role === 'user' ? '你' : '喻栗'}</b>{m.role === 'assistant' ? formatReply(m.content) : m.content}</p>)}
          {waiting && <p className="yuli-message user"><b>你</b>{draft}</p>}
          {waiting && <p>喻栗正在回答…</p>}
          {error && <p className="yuli-notice" role="alert">{error}</p>}
        </div>
        <form onSubmit={send} className="yuli-compose">
          <div className="yuli-budget">全站累计预算 {budget ? '¥' + budget.usedCny.toFixed(3) + ' / ¥' + budget.limitCny.toFixed(2) : '· 状态获取中'} <small>保守估算，含预留</small></div>
          {budget && !budget.configured && <p className="yuli-notice">尚未连接 DeepSeek。请在后端配置密钥后再发送。</p>}
          {budget && budget.usedCny >= budget.limitCny && <p className="yuli-notice" role="alert">全站预算已用尽，AI 回答已暂停。</p>}
          <label className="sr-only" htmlFor="yuli-question">给喻栗的问题</label>
          <div className="yuli-input"><textarea id="yuli-question" ref={input} rows={2} maxLength={1200} readOnly={waiting}
            placeholder="问问喻栗…" value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            <button aria-label="发送问题" disabled={disabled || waiting || !draft.trim()}><ArrowUp size={18} /></button>
          </div>
          <small>对话将发送至 DeepSeek。校园信息来自本站演示数据。</small>
        </form>
      </section>}
      <button ref={launcher} type="button" className="yuli-launcher" aria-label={open ? '收起喻栗校园助手' : '打开喻栗校园助手'}
        aria-expanded={open} aria-controls={open ? 'yuli-panel' : undefined} onClick={() => setOpen(!open)}>
        <span className="yuli-sprite" aria-hidden="true" /><span className="yuli-tag">问喻栗</span>
      </button>
    </div>
  );
}
