import { useEffect, useRef, useState } from 'react';
import { History, MessageSquare, Send } from 'lucide-react';
import { api } from '../services/api.js';

function decodeSafeEntities(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

export function ChatPanel({
  roomCode,
  messages,
  typingUsers,
  notices,
  onSendMessage,
  onTyping,
}) {
  const [tab, setTab] = useState('chat');
  const [text, setText] = useState('');
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const bottomRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, tab]);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const data = await api.get(`/rooms/${roomCode}/history?limit=25`);
      setHistory(data.items || []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (tab === 'history') {
      loadHistory();
    }
  }, [tab, roomCode]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setText('');
    onTyping(false);
  };

  const handleInputChange = (val) => {
    setText(val);
    onTyping(Boolean(val.trim()));
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => onTyping(false), 1800);
  };

  return (
    <div className="flex h-[420px] flex-col rounded-3xl border border-white/10 bg-[#15151F]/90 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              tab === 'chat'
                ? 'bg-[#1ED760]/15 text-[#1ED760]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
              tab === 'history'
                ? 'bg-[#8B5CF6]/20 text-[#C4B5FD]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>History</span>
          </button>
        </div>
      </div>

      {tab === 'chat' ? (
        <>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {notices.slice(-2).map((n) => (
              <p key={n.id} className="text-center text-[11px] text-[#A1A1AA]/80 italic">
                {n.text}
              </p>
            ))}

            {messages.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#A1A1AA]">
                Say hello to everyone listening in this room!
              </p>
            ) : (
              messages.map((m) => (
                <div key={m._id} className="rounded-2xl bg-[#0A0A0F]/70 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F4F4F5]">
                      {m.senderName}{' '}
                      <span className="text-[10px] font-normal text-[#8B5CF6]">{m.senderRole}</span>
                    </span>
                    <span className="text-[10px] text-[#A1A1AA]">
                      {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-[#F4F4F5]/90">
                    {decodeSafeEntities(m.text)}
                  </p>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {typingUsers.length > 0 && (
            <p className="mt-1 text-[11px] text-[#A1A1AA] italic">
              {typingUsers.map((u) => u.name).join(', ')} typing…
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => handleInputChange(e.target.value)}
              maxLength={500}
              placeholder="Send a message..."
              className="flex-1 rounded-full border border-white/10 bg-[#0A0A0F] px-4 py-2 text-xs text-[#F4F4F5] focus:border-[#1ED760] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send chat message"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1ED760] text-[#0A0A0F] hover:brightness-110 transition cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {loadingHistory ? (
            <p className="py-10 text-center text-xs text-[#A1A1AA]">Loading room history…</p>
          ) : history.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#A1A1AA]">No tracks played in this room yet.</p>
          ) : (
            history.map((h) => (
              <div
                key={h._id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/5 bg-[#0A0A0F]/70 p-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={h.trackId?.coverUrl}
                    alt={h.trackId?.title}
                    className="h-9 w-9 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#F4F4F5]">{h.trackId?.title}</p>
                    <p className="truncate text-[11px] text-[#A1A1AA]">
                      {h.trackId?.artist} · Added by {h.addedBy?.name || 'Member'}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {h.skipped && (
                    <span className="block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
                      Skipped
                    </span>
                  )}
                  <span className="text-[10px] text-[#A1A1AA]">
                    {new Date(h.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
