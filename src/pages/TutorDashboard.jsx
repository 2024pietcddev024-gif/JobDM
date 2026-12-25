import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen, Users, ShieldCheck, XCircle, Loader2, User as UserIcon,
  Search, CheckCircle, Activity, Target, Plus, Copy, RefreshCw,
  Download, MessageSquare, Sparkles, Clock, AlertTriangle, Check, X
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useMentorship } from '../context/MentorshipContext';
import apiClient, { API_URL } from '../services/apiClient';
import TeacherAssignmentsTab from '../components/teacher/TeacherAssignmentsTab';
import TeacherStudentProfile from '../components/teacher/TeacherStudentProfile';
import TeacherAiAssistantTab from '../components/teacher/TeacherAiAssistantTab';
import ChatWorkspace from '../components/mentorship/ChatWorkspace';
import NotificationsView from '../components/mentorship/NotificationsView';

const fetchCampusApi = async (path, method = 'GET', body = null, isAnalytics = false) => {
  const basePath = isAnalytics ? '/campus/tutor/analytics' : '/campus/tutor';
  return apiClient[method.toLowerCase()](`${basePath}${path}`, body);
};

export default function TutorDashboard({ initialTab = 'overview', onNavigate }) {
  const { user } = useAuth();
  const { subscribeEvent } = useMentorship() || {};

  const [activeTab, setActiveTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Core Teacher & Mentorship State (100% real DB)
  const [me, setMe] = useState(null);
  const [overview, setOverview] = useState(null);
  const [classes, setClasses] = useState([]);
  const [connections, setConnections] = useState([]);
  const [students, setStudents] = useState([]);
  const [trendsAnalytics, setTrendsAnalytics] = useState(null);

  // Filters & Selections
  const [classSearch, setClassSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('All');
  const [analyticsDaysFilter, setAnalyticsDaysFilter] = useState('30');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [chatStudentId, setChatStudentId] = useState(null);
  const [draftAssignmentPrefill, setDraftAssignmentPrefill] = useState(null);

  // Create Class Modal
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassSubject, setNewClassSubject] = useState('');
  const [newClassYear, setNewClassYear] = useState('2026-2027');
  const [newClassDesc, setNewClassDesc] = useState('');

  // Profile form
  const [profileName, setProfileName] = useState('');

  const loadAll = async () => {
    try {
      setLoading(true);
      setError('');
      const [meRes, ovRes, clsRes, connRes, stuRes, trRes] = await Promise.all([
        fetchCampusApi('/me').catch(() => ({
          full_name: user?.name || user?.full_name,
          email: user?.email,
          college_name: user?.campus?.collegeName,
          role: user?.campus?.role || 'TUTOR'
        })),
        apiClient.get('/mentorship/teacher/overview'),
        apiClient.get('/mentorship/classes'),
        apiClient.get('/mentorship/connections'),
        apiClient.get('/mentorship/teacher/students'),
        fetchCampusApi(`/trends?days=${analyticsDaysFilter}`, 'GET', null, true).catch(() => null)
      ]);

      setMe(meRes);
      setProfileName(meRes?.full_name || user?.name || '');
      setOverview(ovRes);
      setClasses(clsRes.classes || []);
      setConnections(connRes.connections || []);
      setStudents(stuRes.students || []);
      setTrendsAnalytics(trRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.campus?.role === 'TUTOR' || user?.campus?.role === 'SUPER_ADMIN') {
      loadAll();
    }
  }, [user?.id]);

  useEffect(() => {
    setActiveTab(initialTab);
    setError('');
  }, [initialTab]);

  useEffect(() => {
    if (!subscribeEvent) return;
    const u1 = subscribeEvent('connection_updated', () => loadAll());
    const u2 = subscribeEvent('assignment_updated', () => loadAll());
    return () => { u1(); u2(); };
  }, [subscribeEvent]);

  const showToast = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 4000);
  };

  const handleCreateClass = async (e) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    try {
      setLoading(true);
      await apiClient.post('/mentorship/classes', {
        name: newClassName.trim(),
        subject: newClassSubject.trim(),
        academic_year: newClassYear,
        description: newClassDesc.trim()
      });
      setShowCreateClass(false);
      setNewClassName('');
      setNewClassSubject('');
      setNewClassDesc('');
      showToast('Class created with unique invitation code!');
      await loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateCode = async (classId) => {
    try {
      await apiClient.post(`/mentorship/classes/${classId}/regenerate-code`, {});
      showToast('Invitation code regenerated!');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCopyInvite = (code) => {
    const link = `${window.location.origin}/?joinCode=${code}`;
    navigator.clipboard?.writeText(link);
    showToast(`Copied invite link & code (${code}) to clipboard!`);
  };

  const handleConnectionDecision = async (connectionId, status) => {
    try {
      await apiClient.patch(`/mentorship/connections/${connectionId}`, { status });
      showToast(`Student connection ${status.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    try {
      await fetchCampusApi('/profile', 'PUT', { full_name: profileName.trim() });
      showToast('Teacher profile updated!');
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Student Name', 'Email', 'Class', 'Today Task Status', 'Questions Attempted', 'Correct Answers', 'Accuracy (%)', 'Completed Tasks', 'Total Tasks', 'Last Activity'];
    const rows = students.map((s) => [
      `"${(s.full_name || '').replace(/"/g, '""')}"`,
      `"${(s.email || '').replace(/"/g, '""')}"`,
      `"${(s.class_names || '').replace(/"/g, '""')}"`,
      s.latest_task_status || 'NONE',
      s.questions_attempted || 0,
      s.correct_answers || 0,
      s.accuracy_percent ?? 0,
      s.completed_tasks || 0,
      s.total_assigned_tasks || 0,
      s.last_activity_at ? new Date(s.last_activity_at).toISOString() : ''
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interviewiq-student-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInspectStudent = (stu) => {
    setSelectedStudentId(stu.user_id || stu.id);
    setActiveTab('performance');
    if (onNavigate) onNavigate('teacher-performance');
  };

  const handleMessageStudent = (sid) => {
    setChatStudentId(sid);
    setActiveTab('messages');
    if (onNavigate) onNavigate('teacher-messages');
  };

  const handleCreateFromDraft = (draft) => {
    setDraftAssignmentPrefill(draft);
    setActiveTab('daily-tasks');
    if (onNavigate) onNavigate('teacher-daily-tasks');
  };

  const filteredClasses = useMemo(() => {
    if (!classSearch) return classes;
    return classes.filter((c) => c.name?.toLowerCase().includes(classSearch.toLowerCase()) || c.subject?.toLowerCase().includes(classSearch.toLowerCase()));
  }, [classes, classSearch]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const mSearch = !studentSearch ||
        s.full_name?.toLowerCase().includes(studentSearch.toLowerCase()) ||
        s.email?.toLowerCase().includes(studentSearch.toLowerCase());
      const mClass = studentClassFilter === 'All' || (s.class_names || '').includes(studentClassFilter);
      return mSearch && mClass;
    });
  }, [students, studentSearch, studentClassFilter]);

  const pendingConnections = connections.filter((c) => c.status === 'PENDING');

  if (user?.campus?.role !== 'TUTOR' && user?.campus?.role !== 'SUPER_ADMIN') {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <ShieldCheck className="w-16 h-16 text-rose-500 mb-4" />
        <h2 className="text-2xl font-bold">Unauthorized</h2>
        <p className="text-slate-600 dark:text-slate-400 mt-2">Teacher privileges are required.</p>
      </div>
    );
  }

  const stats = overview?.stats || {};

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {success && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 text-sm font-semibold flex items-center gap-2">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          {success}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 text-rose-800 dark:text-rose-300 text-sm font-semibold flex items-center gap-2">
          <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
          {error}
        </div>
      )}

      {/* 1. TEACHER DASHBOARD OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-violet-50 via-indigo-50 to-purple-50 dark:from-violet-950/20 dark:via-indigo-950/20 dark:to-purple-900/10 border border-violet-200 dark:border-violet-800/40 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <span className="px-3 py-1 rounded-full bg-violet-500/15 border border-violet-300 dark:border-violet-700/50 text-violet-800 dark:text-violet-300 text-xs font-extrabold inline-flex items-center gap-1.5 mb-2">
                <BookOpen className="w-3.5 h-3.5" /> Teacher Mentorship Portal {me?.college_name ? `• ${me.college_name}` : ''}
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 dark:text-white font-['Outfit']">
                Welcome back, {me?.full_name || user?.name || 'Teacher'}!
              </h1>
              <p className="text-slate-600 dark:text-slate-400 text-sm mt-1 max-w-xl">
                Monitor connected students, assign daily practice tasks, track real accuracy, and mentor with AI insights.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setShowCreateClass(true)}
                className="px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-700/40 text-violet-700 dark:text-violet-300 font-bold text-xs flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Create Class
              </button>
              <button
                onClick={() => { setActiveTab('daily-tasks'); onNavigate?.('teacher-daily-tasks'); }}
                className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs shadow-md shadow-violet-500/20 flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Assign Daily Task
              </button>
            </div>
          </div>

          {pendingConnections.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-700/40 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                You have {pendingConnections.length} pending student connection request{pendingConnections.length > 1 ? 's' : ''} awaiting approval.
              </div>
              <button
                onClick={() => { setActiveTab('my batches'); onNavigate?.('teacher-batches'); }}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold"
              >
                Review Requests
              </button>
            </div>
          )}

          {/* Real KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-500/30">
              <p className="text-[11px] font-bold text-purple-600 uppercase">Connected Students</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.totalConnectedStudents ?? 0}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">{stats.activeStudents ?? 0} active (7d)</p>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-500/30">
              <p className="text-[11px] font-bold text-emerald-600 uppercase">Completed Today</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.completedTodayCount ?? 0}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">{stats.notStartedTodayCount ?? 0} not started today</p>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-500/30">
              <p className="text-[11px] font-bold text-rose-600 uppercase">Incomplete / Overdue</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stats.incompleteOrOverdueCount ?? 0}</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Students needing follow-up</p>
            </div>

            <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-500/30">
              <p className="text-[11px] font-bold text-blue-600 uppercase">Attempted & Accuracy</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {stats.totalQuestionsAttempted ?? 0}
                <span className="text-sm font-bold text-indigo-600 ml-1.5">
                  ({stats.averageAccuracy != null ? `${stats.averageAccuracy}%` : '—'})
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Genuine recorded attempts</p>
            </div>
          </div>

          {/* Empty state if no connected students yet */}
          {stats.totalConnectedStudents === 0 ? (
            <div className="p-10 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3">
              <Users className="w-12 h-12 mx-auto text-violet-400" />
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">No Connected Students Yet</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Create a class and share its unique invitation code or link with your students. Once students join, their live progress, task completion, and topic accuracy will appear here.
              </p>
              <button
                onClick={() => { setActiveTab('my batches'); onNavigate?.('teacher-batches'); }}
                className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold"
              >
                Go to My Classes & Invite Codes
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm">
                <h3 className="font-bold text-base text-slate-900 dark:text-white mb-1">Topic-Wise Performance</h3>
                <p className="text-xs text-slate-500 mb-4">Accuracy (%) across all connected student attempts</p>
                {overview?.topicPerformance?.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.topicPerformance}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis dataKey="topic" fontSize={10} />
                        <YAxis domain={[0, 100]} fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="accuracy" name="Accuracy (%)" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                    No question attempts recorded by connected students yet.
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-3">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">Recent Student Activity</h3>
                {overview?.recentActivity?.length > 0 ? (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {overview.recentActivity.map((act, i) => (
                      <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 flex items-start justify-between gap-2 text-xs">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{act.student_name}</p>
                          <p className="text-slate-500">{act.description}</p>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {new Date(act.timestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-8 text-center">No recent student activity recorded yet.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. MY CLASSES & INVITATION CODES / REQUESTS */}
      {activeTab === 'my batches' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">My Classes & Connections</h2>
              <p className="text-xs text-slate-500 mt-0.5">Generate class invitation codes, share invite links, and approve or reject student requests.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search classes..."
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                  className="bg-white dark:bg-[#080c14] border border-slate-300 dark:border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs w-52"
                />
              </div>
              <button
                onClick={() => setShowCreateClass(true)}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Create Class
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredClasses.map((c) => (
              <div key={c.id} className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-4">
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <h3 className="font-bold text-lg text-slate-900 dark:text-white font-['Outfit']">{c.name}</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">{c.status}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{c.subject || 'General Prep'} • {c.academic_year}</p>
                  <p className="text-xs font-semibold text-violet-600 mt-2">
                    {c.student_count || 0} Approved Students • {c.pending_count || 0} Pending
                  </p>
                </div>

                {/* Invite Code Box */}
                <div className="p-3 rounded-2xl bg-violet-50/70 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-violet-600">Class Invitation Code</span>
                    <button
                      onClick={() => handleRegenerateCode(c.id)}
                      className="text-[10px] font-bold text-slate-500 hover:text-violet-700 flex items-center gap-1"
                      title="Regenerate code"
                    >
                      <RefreshCw className="w-3 h-3" /> Rotate
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-sm font-black tracking-wider text-slate-900 dark:text-white">{c.invite_code}</code>
                    <button
                      onClick={() => handleCopyInvite(c.invite_code)}
                      className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy Link
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {filteredClasses.length === 0 && (
              <div className="col-span-full p-10 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-500">
                No classes created yet. Click "Create Class" to generate an invitation code for your students.
              </div>
            )}
          </div>

          {/* Connection Requests & Management Table */}
          <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                Student Connection Requests & Status ({connections.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                  <tr>
                    <th className="p-3.5">Student</th>
                    <th className="p-3.5">Class</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Updated</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {connections.map((conn) => (
                    <tr key={conn.id}>
                      <td className="p-3.5">
                        <p className="font-bold text-slate-900 dark:text-white">{conn.student_name}</p>
                        <p className="text-[11px] text-slate-500">{conn.student_email}</p>
                      </td>
                      <td className="p-3.5">{conn.class_name || 'Direct Mentorship'}</td>
                      <td className="p-3.5">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          conn.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                          conn.status === 'PENDING' ? 'bg-amber-100 text-amber-700' :
                          conn.status === 'REJECTED' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {conn.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-500">{new Date(conn.updated_at).toLocaleDateString()}</td>
                      <td className="p-3.5 text-right space-x-2">
                        {conn.status !== 'APPROVED' && (
                          <button
                            onClick={() => handleConnectionDecision(conn.id, 'APPROVED')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                          >
                            Approve
                          </button>
                        )}
                        {conn.status === 'PENDING' && (
                          <button
                            onClick={() => handleConnectionDecision(conn.id, 'REJECTED')}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold"
                          >
                            Reject
                          </button>
                        )}
                        {conn.status === 'APPROVED' && (
                          <button
                            onClick={() => handleConnectionDecision(conn.id, 'REMOVED')}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-bold hover:bg-rose-50 hover:text-rose-700"
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {connections.length === 0 && (
                    <tr><td colSpan="5" className="p-8 text-center text-slate-400">No student connections yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. MY STUDENTS */}
      {activeTab === 'students' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">My Connected Students</h2>
              <p className="text-xs text-slate-500 mt-0.5">Monitor real task status, questions attempted, accuracy, and open individual student profiles.</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search students..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  className="bg-white dark:bg-[#080c14] border border-slate-300 dark:border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs w-52"
                />
              </div>
              <select
                value={studentClassFilter}
                onChange={(e) => setStudentClassFilter(e.target.value)}
                className="bg-white dark:bg-[#080c14] border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="All">All Classes</option>
                {classes.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                <tr>
                  <th className="p-4">Student</th>
                  <th className="p-4">Assigned Class</th>
                  <th className="p-4">Latest Task Status</th>
                  <th className="p-4 text-center">Attempted</th>
                  <th className="p-4 text-center">Correct</th>
                  <th className="p-4 text-center">Accuracy</th>
                  <th className="p-4 text-center">Tasks Done</th>
                  <th className="p-4">Last Activity</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {filteredStudents.map((s) => (
                  <tr key={s.user_id} className="hover:bg-slate-50/50 dark:hover:bg-white/[0.02]">
                    <td className="p-4">
                      <p className="font-bold text-slate-900 dark:text-white">{s.full_name}</p>
                      <p className="text-[11px] text-slate-500">{s.email}</p>
                    </td>
                    <td className="p-4 font-semibold text-slate-700 dark:text-slate-300">{s.class_names}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.latest_task_status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                        s.latest_task_status === 'OVERDUE' ? 'bg-rose-100 text-rose-700' :
                        s.latest_task_status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {s.latest_task_status || 'NO TASKS'}
                      </span>
                    </td>
                    <td className="p-4 text-center font-bold">{s.questions_attempted || 0}</td>
                    <td className="p-4 text-center font-bold text-emerald-600">{s.correct_answers || 0}</td>
                    <td className="p-4 text-center font-bold text-violet-600">
                      {s.accuracy_percent != null ? `${s.accuracy_percent}%` : '—'}
                    </td>
                    <td className="p-4 text-center font-semibold">{s.completed_tasks || 0} / {s.total_assigned_tasks || 0}</td>
                    <td className="p-4 text-slate-500">
                      {s.last_activity_at ? new Date(s.last_activity_at).toLocaleDateString() : 'No activity yet'}
                    </td>
                    <td className="p-4 text-right space-x-1.5">
                      <button
                        onClick={() => handleInspectStudent(s)}
                        className="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 font-bold"
                      >
                        Inspect
                      </button>
                      <button
                        onClick={() => handleMessageStudent(s.user_id)}
                        className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold"
                        title="Message Student"
                      >
                        <MessageSquare className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan="9" className="p-10 text-center text-slate-400">
                      No connected students match your filter. Share your class invitation code to connect students.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. DAILY TASKS & ASSIGNMENTS */}
      {(activeTab === 'daily-tasks' || activeTab === 'assignments') && (
        <TeacherAssignmentsTab
          classes={classes}
          students={students}
          defaultKind={activeTab === 'daily-tasks' ? 'DAILY_TASK' : 'ASSIGNMENT'}
          prefillDraft={draftAssignmentPrefill}
          onClearPrefill={() => setDraftAssignmentPrefill(null)}
          onInspectStudent={handleInspectStudent}
        />
      )}

      {/* 5. INDIVIDUAL STUDENT PERFORMANCE */}
      {activeTab === 'performance' && (
        <TeacherStudentProfile
          studentId={selectedStudentId || students[0]?.user_id || null}
          students={students}
          onSelectStudentId={setSelectedStudentId}
          onBack={() => { setActiveTab('students'); onNavigate?.('teacher-students'); }}
          onMessageStudent={handleMessageStudent}
          onAssignPractice={handleCreateFromDraft}
        />
      )}

      {/* 6. AI TEACHING ASSISTANT */}
      {activeTab === 'ai-assistant' && (
        <TeacherAiAssistantTab
          students={students}
          onCreateFromDraft={handleCreateFromDraft}
        />
      )}

      {/* 7. REAL-TIME MESSAGES */}
      {activeTab === 'messages' && (
        <ChatWorkspace
          initialOtherUserId={chatStudentId}
          onOpenConnect={() => { setActiveTab('my batches'); onNavigate?.('teacher-batches'); }}
        />
      )}

      {/* 8. NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <NotificationsView onNavigate={onNavigate} isTeacher={true} />
      )}

      {/* 9. REPORTS & ANALYTICS (Real data + real CSV export) */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">Reports & Analytics</h2>
              <p className="text-xs text-slate-500 mt-0.5">Real student attempt and interview metrics across your connected classes.</p>
            </div>
            <button
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-violet-500/20"
            >
              <Download className="w-4 h-4" /> Export Student Report (CSV)
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm">
              <h3 className="font-bold text-base text-slate-900 dark:text-white mb-1">Topic Performance Across Students</h3>
              <p className="text-xs text-slate-500 mb-4">Real accuracy (%) & attempts by topic</p>
              {overview?.topicPerformance?.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.topicPerformance}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="topic" fontSize={10} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="accuracy" name="Accuracy (%)" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="attempted" name="Attempted" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No topic attempt records available yet.
                </div>
              )}
            </div>

            <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm">
              <h3 className="font-bold text-base text-slate-900 dark:text-white mb-1">Mock Interview Trends</h3>
              <p className="text-xs text-slate-500 mb-4">Real interview volume & average scores</p>
              {trendsAnalytics?.interviewTrends?.length > 0 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendsAnalytics.interviewTrends}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="date" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="totalInterviews" name="Interviews" stroke="#3b82f6" strokeWidth={2} />
                      <Line type="monotone" dataKey="averageScore" name="Avg Score (%)" stroke="#8b5cf6" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No completed mock interviews recorded for your students yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 10. TEACHER PROFILE */}
      {activeTab === 'profile' && (
        <div className="p-6 md:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 max-w-2xl shadow-sm space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-violet-600 text-white font-black text-2xl flex items-center justify-center">
              {me?.full_name?.charAt(0) || 'T'}
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white font-['Outfit']">{me?.full_name || 'Teacher Account'}</h2>
              <p className="text-xs text-slate-500">
                {me?.college_name || 'InterviewIQ Verified Mentor'} • Role: {me?.role || 'TUTOR'}
              </p>
            </div>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Full Name</label>
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#080c14] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Email</label>
              <input
                type="email"
                disabled
                value={me?.email || user?.email || ''}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-sm text-slate-500"
              />
            </div>
            <button type="submit" className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs">
              Update Profile
            </button>
          </form>
        </div>
      )}

      {/* CREATE CLASS MODAL */}
      {showCreateClass && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-white/10 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white font-['Outfit']">Create New Class</h3>
            <form onSubmit={handleCreateClass} className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Class Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CSE Placement Cohort 2026"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Subject / Focus</label>
                <input
                  type="text"
                  placeholder="e.g. DSA & System Design"
                  value={newClassSubject}
                  onChange={(e) => setNewClassSubject(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Academic Year</label>
                <input
                  type="text"
                  value={newClassYear}
                  onChange={(e) => setNewClassYear(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={newClassDesc}
                  onChange={(e) => setNewClassDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateClass(false)} className="px-4 py-2 rounded-xl border font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="px-5 py-2 rounded-xl bg-violet-600 text-white font-bold">
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
