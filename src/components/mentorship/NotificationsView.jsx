import React, { useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, MessageSquare, BookOpen, Sparkles, UserPlus, AlertTriangle } from 'lucide-react';
import { useMentorship } from '../../context/MentorshipContext';

const TYPE_CONFIG = {
  NEW_ASSIGNMENT: { icon: BookOpen, badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' },
  DEADLINE_APPROACHING: { icon: AlertTriangle, badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  STUDENT_OVERDUE: { icon: AlertTriangle, badge: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
  TASK_SUBMITTED: { icon: CheckCircle2, badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
  TEACHER_FEEDBACK: { icon: Sparkles, badge: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300' },
  NEW_MESSAGE: { icon: MessageSquare, badge: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300' },
  AI_RECOMMENDATION: { icon: Sparkles, badge: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300' },
  CONNECTION_REQUEST: { icon: UserPlus, badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' }
};

export default function NotificationsView({ onNavigate, isTeacher = false }) {
  const { notifications, unreadNotifications, markNotificationRead, markAllNotificationsRead } = useMentorship();
  const [filter, setFilter] = useState('ALL');

  const visible = filter === 'UNREAD' ? notifications.filter((n) => !n.is_read) : notifications;

  const handleOpen = (notif) => {
    if (!notif.is_read) markNotificationRead(notif.id);
    if (!onNavigate) return;
    if (notif.entity_type === 'CONVERSATION') {
      if (isTeacher) onNavigate('teacher-messages');
      else onNavigate('student-communication', { tab: 'messages' });
    } else if (notif.entity_type === 'ASSIGNMENT') {
      if (isTeacher) onNavigate('teacher-assignments');
      else onNavigate('student-learning', { tab: 'tasks' });
    } else if (notif.entity_type === 'FEEDBACK') {
      if (isTeacher) onNavigate('teacher-performance');
      else onNavigate('student-learning', { tab: 'feedback' });
    } else if (notif.entity_type === 'CONNECTION' || notif.entity_type === 'CLASS') {
      onNavigate(isTeacher ? 'teacher-batches' : 'profile');
    } else if (notif.entity_type === 'NOTICE') {
      if (isTeacher) onNavigate('teacher-notifications');
      else onNavigate('student-communication', { tab: 'notices' });
    } else if (notif.entity_type === 'AI_RECOMMENDATION' || notif.entity_type === 'LEARNING_PLAN') {
      if (isTeacher) onNavigate('teacher-ai-assistant');
      else onNavigate('student-learning', { tab: 'assistant' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">
            Notifications & Reminders
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time alerts for assignments, submissions, feedback, messages, and connection updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-white/5 p-1">
            {['ALL', 'UNREAD'].map((tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  filter === tab
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {tab === 'ALL' ? `All (${notifications.length})` : `Unread (${unreadNotifications})`}
              </button>
            ))}
          </div>

          {unreadNotifications > 0 && (
            <button
              onClick={markAllNotificationsRead}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <Bell className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
          <p className="font-bold text-slate-700 dark:text-slate-200 text-sm">No notifications to display</p>
          <p className="text-xs text-slate-500 mt-1">You are completely caught up.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((n) => {
            const cfg = TYPE_CONFIG[n.type] || { icon: Bell, badge: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300' };
            const Icon = cfg.icon;
            return (
              <div
                key={n.id}
                onClick={() => handleOpen(n)}
                className={`p-4 rounded-2xl border cursor-pointer transition-all flex items-start justify-between gap-4 ${
                  n.is_read
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/10 opacity-80'
                    : 'bg-indigo-50/70 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-500/30 shadow-xs'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cfg.badge}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</h4>
                      {!n.is_read && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">{n.body}</p>
                    <p className="text-[10px] text-slate-400 mt-1.5">{new Date(n.created_at).toLocaleString()}</p>
                  </div>
                </div>
                {!n.is_read && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      markNotificationRead(n.id);
                    }}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                  >
                    Mark read
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
