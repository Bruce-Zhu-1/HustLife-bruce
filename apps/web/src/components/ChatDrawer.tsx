import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquare, Send, X, Wifi } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../store/AuthContext';

interface Conversation {
  peerId: string;
  peerName: string;
  lastMessage: string;
  lastTime: string;
  contextType: string;
}

interface ChatMsg {
  id: string;
  sender_id: string;
  sender_name: string;
  receiver_id: string;
  content: string;
  created_at: string;
}

export const ChatDrawer: React.FC<{
  open: boolean;
  initialPeer?: { id: string; name: string; contextType?: string; contextId?: string } | null;
  onClose: () => void;
}> = ({ open, initialPeer, onClose }) => {
  const { user, wsConnected, lastWsEvent, notify } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activePeer, setActivePeer] = useState<{ id: string; name: string } | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<{ conversations: Conversation[] }>('/api/market/chat/conversations');
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  }, []);

  const loadMessages = useCallback(async (peerId: string) => {
    try {
      const res = await api.get<{ messages: ChatMsg[] }>(`/api/market/chat/messages?peerId=${encodeURIComponent(peerId)}`);
      setMessages(res.messages);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    loadConversations();
    if (initialPeer) {
      setActivePeer({ id: initialPeer.id, name: initialPeer.name });
      loadMessages(initialPeer.id);
    }
  }, [open, initialPeer, loadConversations, loadMessages]);

  useEffect(() => {
    if (!open || !lastWsEvent || lastWsEvent.type !== 'CHAT_MESSAGE') return;
    loadConversations();
    if (activePeer) loadMessages(activePeer.id);
  }, [open, lastWsEvent, activePeer, loadConversations, loadMessages]);

  useEffect(() => {
    if (!open || wsConnected) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void loadConversations();
      if (activePeer) void loadMessages(activePeer.id);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [open, wsConnected, activePeer, loadConversations, loadMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !draft.trim()) return;
    setSending(true);
    try {
      await api.post('/api/market/chat/messages', {
        receiverId: activePeer.id,
        contextType: initialPeer?.contextType ?? 'market',
        contextId: initialPeer?.contextId,
        content: draft.trim(),
      });
      setDraft('');
      await loadMessages(activePeer.id);
      await loadConversations();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end hust-scrim">
      <div className="hust-card flex h-full w-full max-w-2xl flex-col !rounded-none sm:!rounded-l-3xl overflow-hidden animate-rise">
        <div className="flex items-center justify-between px-6 py-5 hairline-b">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-full flex items-center justify-center bg-[var(--surface-subtle)]">
              <MessageSquare className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <div>
              <div className="serif text-[24px] leading-none">私信</div>
              <div className="text-[11.5px] text-[var(--text-muted)] flex items-center gap-1.5 mt-1.5">
                <Wifi className="h-3 w-3" />
                {wsConnected ? '实时连接中' : '轮询模式'}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="hust-icon-btn cursor-pointer">
            <X className="h-5 w-5" strokeWidth={1.7} />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* 会话列表 */}
          <div className="w-52 shrink-0 border-r border-[var(--border-color)] overflow-y-auto p-2.5 space-y-1.5 bg-[var(--surface-subtle)]/40">
            <div className="px-2 py-1 text-xs font-semibold text-[var(--text-muted)]">最近会话</div>
            {conversations.length === 0 && (
              <div className="px-2 py-4 text-xs text-[var(--text-muted)]">暂无私信记录，可在二手市场或跑腿大厅点击“私信”发起沟通。</div>
            )}
            {conversations.map((cv) => (
              <button
                key={cv.peerId}
                onClick={() => {
                  setActivePeer({ id: cv.peerId, name: cv.peerName });
                  loadMessages(cv.peerId);
                }}
                className={`w-full text-left rounded-xl p-2.5 transition cursor-pointer ${
                  activePeer?.id === cv.peerId
                    ? 'hust-active'
                    : 'hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <div className="text-sm font-medium truncate">{cv.peerName}</div>
                <div className={`text-xs truncate mt-0.5 ${activePeer?.id === cv.peerId ? 'opacity-70' : 'text-[var(--text-muted)]'}`}>
                  {cv.lastMessage}
                </div>
              </button>
            ))}
          </div>

          {/* 聊天区 */}
          <div className="flex flex-1 flex-col min-w-0">
            <div className="border-b border-[var(--border-color)] px-4 py-2.5 text-sm font-semibold">
              {activePeer ? `与 ${activePeer.name} 沟通中` : '请选择左侧会话'}
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((m) => {
                const mine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div className="text-[11px] text-[var(--text-muted)] mb-1">
                      {m.sender_name} · {m.created_at.slice(11, 16)}
                    </div>
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                        mine
                          ? 'hust-active rounded-br-md'
                          : 'bg-[var(--surface-subtle)] text-[var(--text-main)] rounded-bl-sm'
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                );
              })}
            </div>
            {activePeer && (
              <form onSubmit={handleSend} className="border-t border-[var(--border-color)] p-3 flex gap-2">
                <input
                  className="hust-input flex-1"
                  placeholder="输入消息，约定校内面交地点（如百景园/东九门口）..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="hust-btn-primary px-4 py-2 text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="h-4 w-4" /> 发送
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
