import React, { useState, useEffect } from 'react';
import { UserPlus, Link2, CheckCircle2, Clock, XCircle, Loader2, Users, MessageSquare } from 'lucide-react';
import apiClient from '../../services/apiClient';
import { useMentorship } from '../../context/MentorshipContext';

const STATUS_BADGE = {
  APPROVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/40',
  PENDING: 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300 border-amber-200 dark:border-amber-800/40',
  REJECTED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 border-rose-200 dark:border-rose-800/40',
  REMOVED: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-400 border-slate-200 dark:border-white/10'
};

export default function StudentConnectionsCard({ onMessageTeacher }) {
  const { subscribeEvent } = useMentorship() || {};
  const [inviteCode, setInviteCode] = useState('');
  const [connections, setConnections] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [requestingId, setRequestingId] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [showDirectory, setShowDirectory] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [cRes, dRes] = await Promise.all([
        apiClient.get('/mentorship/connections'),
        apiClient.get('/mentorship/teachers/directory').catch(() => ({ teachers: [] }))
      ]);
      setConnections(cRes.connections || []);
      setTeachers(dRes.teachers || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get('joinCode');
    if (codeFromUrl) setInviteCode(codeFromUrl);
  }, []);

  useEffect(() => {
    if (!subscribeEvent) return;
    return subscribeEvent('connection_updated', () => loadData());
  }, [subscribeEvent]);

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    try {
      setJoining(true);
      setError('');
      setMsg('');
      const res = await apiClient.post('/mentorship/classes/join-by-code', {
        inviteCode: inviteCode.trim()
      });
      setMsg(res.message || 'Joined class successfully!');
      setInviteCode('');
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleRequestTeacher = async (teacherId, classId = null) => {
    try {
      setRequestingId(teacherId);
      setError('');
      setMsg('');
      await apiClient.post('/mentorship/connections/request', { teacherId, classId });
      setMsg('Connection request sent! Waiting for teacher approval.');
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setRequestingId(null);
    }
  };

  return (
    <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-5">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Teacher & Class Connections
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Join your teacher’s class with an invitation code or request mentorship approval.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDirectory((v) => !v)}
          className="px-3.5 py-2 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100"
        >
          {showDirectory ? 'Hide Teacher Directory' : 'Browse Teachers'}
        </button>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-700/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-700/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Join by Class Invite Code */}
      <form onSubmit={handleJoinByCode} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Enter Class Invitation Code (e.g. IQ-A1B2C3)"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 uppercase"
          />
        </div>
        <button
          type="submit"
          disabled={joining || !inviteCode.trim()}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
        >
          {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
          Join Class
        </button>
      </form>

      {/* Teacher Directory for Connection Requests */}
      {showDirectory && (
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10 space-y-3">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Available Teachers
          </p>
          {teachers.length === 0 ? (
            <p className="text-xs text-slate-500">No teachers available to request right now.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {teachers.map((t) => (
                <div key={t.teacher_id} className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{t.full_name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{t.college_name || 'Verified Mentor'}</p>
                  </div>
                  {t.connection_status ? (
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[t.connection_status] || STATUS_BADGE.PENDING}`}>
                      {t.connection_status}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={requestingId === t.teacher_id}
                      onClick={() => handleRequestTeacher(t.teacher_id, t.classes?.[0]?.id || null)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
                    >
                      {requestingId === t.teacher_id ? 'Sending...' : 'Request'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Existing Connections List */}
      <div className="space-y-2.5">
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Your Assigned Teachers & Connection Status
        </p>
        {loading ? (
          <div className="py-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-indigo-500" /></div>
        ) : connections.length === 0 ? (
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-dashed border-slate-200 dark:border-white/10 text-center text-xs text-slate-500">
            You are not connected to any teacher yet. Enter a class invitation code above to connect.
          </div>
        ) : (
          <div className="space-y-2">
            {connections.map((conn) => (
              <div key={conn.id} className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center">
                    {conn.teacher_name?.charAt(0) || 'T'}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{conn.teacher_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {conn.class_name ? `${conn.class_name} • ` : ''}{conn.teacher_email}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[conn.status] || STATUS_BADGE.PENDING}`}>
                    {conn.status}
                  </span>
                  {conn.status === 'APPROVED' && onMessageTeacher && (
                    <button
                      type="button"
                      onClick={() => onMessageTeacher(conn.teacher_user_id)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-1"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
