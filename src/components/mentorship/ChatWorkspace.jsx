import React, { useState, useEffect, useRef } from 'react';
import {
  Send, Search, MessageSquare, CheckCheck, Check, Loader2,
  User, ArrowLeft, Sparkles, Wifi
} from 'lucide-react';
import apiClient from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useMentorship } from '../../context/MentorshipContext';

export default function ChatWorkspace({ initialOtherUserId = null, onOpenConnect = null }) {
  const { user } = useAuth();
  const { subscribeEvent, refreshUnreadMessages, streamConnected } = useMentorship();
  const isTeacher = user?.campus?.role === 'TUTOR' || user?.campus?.role === 'SUPER_ADMIN';

  const [conversations, setConversations] = useState([]);
  const [selectedConv, setSelectedConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const bottomRef = useRef(null);
  const selectedConvRef = useRef(null);
  selectedConvRef.current = selectedConv;

  const loadConversations = async (query = searchQuery) => {
    try {
      setLoadingConvs(true);
      const q = query ? `?search=${encodeURIComponent(query)}` : '';
      const data = await apiClient.get(`/mentorship/conversations${q}`);
      setConversations(data.conversations || []);
      return data.conversations || [];
    } catch (err) {
      setError(err.message);
      return [];
    } finally {
      setLoadingConvs(false);
    }
  };

  const openConversation = async (conv) => {
    setSelectedConv(conv);
    setError('');
    try {
      setLoadingMsgs(true);
      const data = await apiClient.get(`/mentorship/conversations/${conv.id}/messages`);
      setMessages(data.messages || []);
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, unread_count: 0 } : c))
      );
      refreshUnreadMessages();
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      let convs = await loadConversations('');
      if (initialOtherUserId) {
        try {
          const opened = await apiClient.post('/mentorship/conversations', { otherUserId: initialOtherUserId });
          if (opened.conversation) {
            convs = await loadConversations('');
            const match = convs.find((c) => c.id === opened.conversation.id) || opened.conversation;
            openConversation(match);
            return;
          }
        } catch (err) {
          setError(err.message);
        }
      }
      if (convs.length > 0 && !selectedConvRef.current && window.innerWidth >= 768) {
        openConversation(convs[0]);
      }
    };
    init();
  }, [initialOtherUserId]);

  // Real-time incoming messages & read receipts via SSE
  useEffect(() => {
    const unsubMsg = subscribeEvent('message', (msg) => {
      const current = selectedConvRef.current;
      if (current && msg.conversation_id === current.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_user_id !== user?.id) {
          apiClient.post(`/mentorship/conversations/${current.id}/read`, {}).catch(() => {});
        }
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== msg.conversation_id) return c;
          const isCurrent = current && current.id === c.id;
          return {
            ...c,
            last_message_preview: msg.body.slice(0, 120),
            last_message_at: msg.created_at,
            unread_count: isCurrent || msg.sender_user_id === user?.id ? 0 : Number(c.unread_count || 0) + 1
          };
        })
      );
    });

    const unsubRead = subscribeEvent('message_read', (evt) => {
      const current = selectedConvRef.current;
      if (current && evt.conversationId === current.id) {
        setMessages((prev) =>
          prev.map((m) => (m.sender_user_id === user?.id && !m.read_at ? { ...m, read_at: evt.readAt } : m))
        );
      }
    });

    return () => {
      unsubMsg();
      unsubRead();
    };
  }, [subscribeEvent, user?.id]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!selectedConv || !draft.trim() || sending) return;
    const body = draft.trim();
    setDraft('');
    setSending(true);
    setError('');
    try {
      const res = await apiClient.post(`/mentorship/conversations/${selectedConv.id}/messages`, { body });
      if (res.message) {
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
        setConversations((prev) =>
          prev.map((c) =>
            c.id === selectedConv.id
              ? { ...c, last_message_preview: body.slice(0, 120), last_message_at: res.message.created_at }
              : c
          )
        );
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
    } catch (err) {
      setDraft(body);
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const getOtherParticipant = (conv) => {
    if (isTeacher) {
      return { name: conv.student_name, email: conv.student_email, roleLabel: 'Student' };
    }
    return { name: conv.teacher_name, email: conv.teacher_email, roleLabel: 'Teacher' };
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">
            Messages
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time 1-to-1 mentorship communication between teachers and connected students.
          </p>
        </div>
        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
          streamConnected
            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-700/40 dark:text-emerald-300'
            : 'bg-slate-100 border-slate-200 text-slate-600 dark:bg-white/5 dark:border-white/10 dark:text-slate-400'
        }`}>
          <Wifi className="w-3.5 h-3.5" />
          {streamConnected ? 'Real-Time Connected' : 'Syncing'}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-hidden shadow-sm min-h-[540px] max-h-[72vh]">
        {/* Left Conversation List */}
        <div className={`md:col-span-4 border-r border-slate-200 dark:border-white/10 flex flex-col ${
          selectedConv ? 'hidden md:flex' : 'flex'
        }`}>
          <div className="p-3 border-b border-slate-200 dark:border-white/10">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search conversations..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  loadConversations(e.target.value);
                }}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
            {loadingConvs ? (
              <div className="p-8 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <MessageSquare className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  No conversations yet.
                </p>
                <p className="text-[11px] text-slate-500">
                  {isTeacher
                    ? 'Approve or invite students into your class to unlock direct messaging.'
                    : 'Join a teacher’s class using an invitation code to message your mentor.'}
                </p>
                {onOpenConnect && (
                  <button
                    onClick={onOpenConnect}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"
                  >
                    {isTeacher ? 'Manage Classes' : 'Connect With a Teacher'}
                  </button>
                )}
              </div>
            ) : (
              conversations.map((c) => {
                const other = getOtherParticipant(c);
                const isSelected = selectedConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => openConversation(c)}
                    className={`w-full p-3.5 text-left transition-colors flex items-start gap-3 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/30 border-l-4 border-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center shrink-0">
                      {other.name?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {other.name}
                        </span>
                        {Number(c.unread_count) > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                            {c.unread_count}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {c.last_message_preview || c.class_name || other.roleLabel}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Message Thread */}
        <div className={`md:col-span-8 flex flex-col ${
          selectedConv ? 'flex' : 'hidden md:flex'
        }`}>
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <MessageSquare className="w-12 h-12 mb-3 opacity-40" />
              <p className="text-sm font-semibold">Select a conversation to start messaging</p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="p-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between bg-slate-50/70 dark:bg-white/[0.02]">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setSelectedConv(null)}
                    className="md:hidden p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center">
                    {getOtherParticipant(selectedConv).name?.charAt(0)?.toUpperCase() || 'U'}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {getOtherParticipant(selectedConv).name}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {getOtherParticipant(selectedConv).roleLabel}
                      {selectedConv.class_name ? ` • ${selectedConv.class_name}` : ''}
                    </p>
                  </div>
                </div>
              </div>

              {/* Messages List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-[#0b0f19]/40">
                {loadingMsgs ? (
                  <div className="py-12 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-500">
                    No messages yet. Say hello or ask a question about an assignment!
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_user_id === user?.id;
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            isMine
                              ? 'bg-indigo-600 text-white rounded-br-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-bl-sm'
                          }`}
                        >
                          {m.assignment_title && (
                            <div className={`text-[10px] font-bold mb-1 px-2 py-0.5 rounded inline-block ${
                              isMine ? 'bg-white/20 text-white' : 'bg-indigo-50 text-indigo-700'
                            }`}>
                              Re: {m.assignment_title}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words leading-relaxed text-[13px]">{m.body}</p>
                          <div className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                            isMine ? 'text-indigo-200' : 'text-slate-400'
                          }`}>
                            <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {isMine && (
                              m.read_at ? <CheckCheck className="w-3 h-3 text-emerald-300" /> : <Check className="w-3 h-3" />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Write a message..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
