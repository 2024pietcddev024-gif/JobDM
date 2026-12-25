import React, { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCircle2, Clock, Loader2, AlertTriangle, Megaphone } from 'lucide-react';
import apiClient from '../../services/apiClient';
import { useMentorship } from '../../context/MentorshipContext';

export default function NoticesFeedView() {
  const { subscribeEvent, refreshNotifications } = useMentorship() || {};
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');

  const loadNotices = useCallback(async (showSpinner = false) => {
    try {
      if (showSpinner) setLoading(true);
      setError('');
      const data = await apiClient.get('/campus/notices');
      setNotices(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to load college notices');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotices(true);
  }, [loadNotices]);

  useEffect(() => {
    if (!subscribeEvent) return;
    const unsub = subscribeEvent('notification', (notif) => {
      if (notif?.entity_type === 'NOTICE' || notif?.type === 'NEW_NOTICE') {
        loadNotices(false);
      }
    });
    return () => unsub();
  }, [subscribeEvent, loadNotices]);

  const handleMarkRead = async (noticeId) => {
    try {
      await apiClient.post(`/campus/notices/${noticeId}/read`, {});
      setNotices((prev) =>
        prev.map((n) => (n.id === noticeId ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
      );
      if (refreshNotifications) refreshNotifications();
    } catch (err) {
      setError(err.message || 'Failed to mark notice as read');
    }
  };

  const unreadCount = notices.filter((n) => !n.is_read).length;
  const visible = filter === 'UNREAD' ? notices.filter((n) => !n.is_read) : filter === 'READ' ? notices.filter((n) => n.is_read) : notices;

  if (loading) {
    return (
      <div className="py-12 flex justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-600" /> College Notices & Announcements
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official announcements published for your account, department, or batch.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-white/5 p-1">
          {[
            { id: 'ALL', label: `All (${notices.length})` },
            { id: 'UNREAD', label: `Unread (${unreadCount})` },
            { id: 'READ', label: `Read (${notices.length - unreadCount})` }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setFilter(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                filter === t.id
                  ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <Bell className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="font-bold text-sm text-slate-700 dark:text-slate-200">No notices to display</p>
          <p className="text-xs text-slate-500 mt-1">Official announcements intended for you will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`p-5 rounded-2xl border transition-all space-y-2.5 ${
                n.is_read
                  ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/10'
                  : 'bg-indigo-50/60 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-500/30 shadow-xs'
              }`}
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    n.priority === 'URGENT' ? 'bg-rose-100 text-rose-700' :
                    n.priority === 'HIGH' ? 'bg-amber-100 text-amber-800' :
                    'bg-indigo-100 text-indigo-700'
                  }`}>
                    {n.priority}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    {n.category}
                  </span>
                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                </div>

                {!n.is_read ? (
                  <button
                    onClick={() => handleMarkRead(n.id)}
                    className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold"
                  >
                    Mark as Read
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Read
                  </span>
                )}
              </div>

              <h3 className="text-base font-bold text-slate-900 dark:text-white">{n.title}</h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{n.content}</p>

              <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Published {new Date(n.published_at || n.created_at).toLocaleString()}
                </span>
                <span>From: <strong className="text-slate-700 dark:text-slate-300">{n.author_name || 'College Admin'}</strong></span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
