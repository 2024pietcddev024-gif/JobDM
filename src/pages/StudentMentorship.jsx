import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2, Play, Sparkles, BookOpen, MessageSquare,
  Loader2, Bot, Send, Award, CheckSquare, Square, Target,
  AlertTriangle, TrendingUp
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import apiClient from '../services/apiClient';
import { useAuth } from '../context/AuthContext';
import { useMentorship } from '../context/MentorshipContext';
import TaskPracticeModal from '../components/mentorship/TaskPracticeModal';
import StudentConnectionsCard from '../components/mentorship/StudentConnectionsCard';
import ChatWorkspace from '../components/mentorship/ChatWorkspace';
import NotificationsView from '../components/mentorship/NotificationsView';

const STATUS_BADGE = {
  NOT_STARTED: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300',
  IN_PROGRESS: 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
  COMPLETED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  OVERDUE: 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
};

export default function StudentMentorship({
  section = 'daily-tasks',
  tasksView: controlledTasksView = null,
  onTasksViewChange = null,
  onNavigate,
  onMessageTeacher: externalOnMessageTeacher = null,
  embedded = false
}) {
  const { user } = useAuth();
  const { subscribeEvent } = useMentorship() || {};

  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [overview, setOverview] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [localTasksView, setLocalTasksView] = useState(
    section === 'assignments' ? 'all' : 'daily'
  );
  const [activeAssignmentId, setActiveAssignmentId] = useState(null);
  const [chatTeacherId, setChatTeacherId] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  // AI Study Assistant state
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [assistantMode, setAssistantMode] = useState('EXPLAIN');
  const [assistantMessages, setAssistantMessages] = useState([]);
  const [assistantLoading, setAssistantLoading] = useState(false);

  const tasksView = controlledTasksView ?? localTasksView;
  const setTasksView = (next) => {
    if (onTasksViewChange) onTasksViewChange(next);
    else setLocalTasksView(next);
  };

  useEffect(() => {
    if (controlledTasksView === null) {
      if (section === 'assignments') setLocalTasksView('all');
      else if (section === 'daily-tasks') setLocalTasksView('daily');
    }
  }, [section, controlledTasksView]);

  const loadAll = useCallback(async (showSpinner = false) => {
    try {
      if (showSpinner) setLoading(true);
      setError('');
      const [ov, asg, fb] = await Promise.all([
        apiClient.get('/mentorship/student/overview'),
        apiClient.get('/mentorship/assignments'),
        apiClient.get('/mentorship/feedback')
      ]);
      setOverview(ov);
      setAssignments(asg.assignments || []);
      setFeedbackList(fb.feedback || []);
      setHasLoaded(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load once on mount (tab switches reuse cached state without full reload)
  useEffect(() => {
    if (!hasLoaded) {
      loadAll(true);
    }
  }, [hasLoaded, loadAll]);

  // Real-time background refresh on server events
  useEffect(() => {
    if (!subscribeEvent) return;
    const unsub1 = subscribeEvent('assignment_updated', () => loadAll(false));
    const unsub2 = subscribeEvent('feedback_received', () => loadAll(false));
    const unsub3 = subscribeEvent('connection_updated', () => loadAll(false));
    return () => { unsub1(); unsub2(); unsub3(); };
  }, [subscribeEvent, loadAll]);

  const handleRunSelfAnalysis = async () => {
    if (!user?.id) return;
    try {
      setAnalyzing(true);
      setError('');
      await apiClient.post(`/mentorship/ai/analyze/${user.id}`, {});
      await loadAll(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTogglePlanStep = async (plan, stepIdx) => {
    const nextSteps = (plan.steps || []).map((st, idx) =>
      idx === stepIdx ? { ...st, completed: !st.completed } : st
    );
    try {
      await apiClient.patch(`/mentorship/ai/learning-plans/${plan.id}`, { steps: nextSteps });
      await loadAll(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateFollowThrough = async (fbId, nextStatus) => {
    try {
      await apiClient.patch(`/mentorship/feedback/${fbId}/follow-through`, {
        studentAcknowledged: true,
        followThroughStatus: nextStatus
      });
      await loadAll(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAskAssistant = async (e) => {
    e.preventDefault();
    if (!assistantPrompt.trim()) return;
    const userMsg = assistantPrompt.trim();
    setAssistantMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setAssistantPrompt('');
    try {
      setAssistantLoading(true);
      const res = await apiClient.post('/mentorship/ai/student-assistant', {
        prompt: userMsg,
        mode: assistantMode
      });
      setAssistantMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setAssistantMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${err.message}` }]);
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleMessageTeacher = (teacherId) => {
    if (externalOnMessageTeacher) {
      externalOnMessageTeacher(teacherId);
      return;
    }
    setChatTeacherId(teacherId);
    if (onNavigate) onNavigate('student-communication', { tab: 'messages', teacherId });
  };

  if (section === 'messages') {
    return (
      <ChatWorkspace
        initialOtherUserId={chatTeacherId}
        onOpenConnect={() => onNavigate && onNavigate('profile')}
      />
    );
  }

  if (section === 'notifications') {
    return <NotificationsView onNavigate={onNavigate} isTeacher={false} />;
  }

  if (loading && !overview) {
    return (
      <div className="min-h-[38vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-indigo-600 dark:text-indigo-400" />
      </div>
    );
  }

  const summary = overview?.summary || {};
  const isTasksTab = section === 'daily-tasks' || section === 'assignments';
  const filteredAssignments = assignments.filter((a) => {
    if (tasksView === 'daily' && a.task_kind !== 'DAILY_TASK') return false;
    if (statusFilter === 'ALL') return true;
    return a.status === statusFilter;
  });

  const hasConnectedTeacher = overview?.connections?.some((c) => c.status === 'APPROVED');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: DAILY TASKS & ALL ASSIGNMENTS */}
      {isTasksTab && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {!embedded ? (
              <div>
                <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
                  {tasksView === 'daily' ? 'Daily Practice Tasks' : 'My Assignments'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Complete teacher-assigned practice tasks. Accuracy and completion reflect genuine recorded attempts.
                </p>
              </div>
            ) : (
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 w-fit">
                <button
                  type="button"
                  onClick={() => setTasksView('daily')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    tasksView === 'daily'
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Daily Tasks ({assignments.filter((a) => a.task_kind === 'DAILY_TASK').length})
                </button>
                <button
                  type="button"
                  onClick={() => setTasksView('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    tasksView === 'all'
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All Assignments ({assignments.length})
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              {['ALL', 'NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                    statusFilter === st
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Assigned</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalAssignments || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Completed</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.completedTasks || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wide">Pending / Overdue</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {summary.pendingTasks || 0}
                <span className="text-xs font-bold text-rose-600 dark:text-rose-400 ml-1.5">
                  ({summary.overdueTasks || 0} overdue)
                </span>
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">Accuracy</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {summary.totalAttempted > 0 ? `${summary.overallAccuracy}%` : '—'}
              </p>
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <div className="space-y-5">
              <div className="p-10 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                <BookOpen className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  No tasks matching this view
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  {hasConnectedTeacher
                    ? 'Your teacher has not assigned tasks for this filter yet.'
                    : 'Connect to a teacher class using an invitation code below to receive daily tasks and assignments.'}
                </p>
              </div>
              {!hasConnectedTeacher && (
                <StudentConnectionsCard onMessageTeacher={handleMessageTeacher} />
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredAssignments.map((task) => (
                <div
                  key={task.id}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs hover:border-indigo-300 dark:hover:border-indigo-500/40 transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                        {task.topic} • {task.difficulty}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[task.status] || STATUS_BADGE.NOT_STARTED}`}>
                        {task.status.replace('_', ' ')}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-['Outfit']">
                      {task.title}
                    </h3>
                    {task.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{task.description}</p>
                    )}

                    <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                        <span className="text-[10px] text-slate-400 block">Questions</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {task.attempted_count}/{task.assigned_questions_count}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                        <span className="text-[10px] text-slate-400 block">Accuracy</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {task.attempted_count > 0 ? `${task.correct_count} (${Math.round(task.accuracy_percent)}%)` : '—'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5">
                        <span className="text-[10px] text-slate-400 block">Due Date</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {new Date(task.due_date).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Assigned by <strong className="text-slate-700 dark:text-slate-300">{task.teacher_name}</strong>
                      {task.class_name ? ` (${task.class_name})` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100 dark:border-white/5">
                    <button
                      onClick={() => setActiveAssignmentId(task.assignment_id)}
                      className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {task.status === 'COMPLETED'
                        ? 'Review Submission'
                        : task.status === 'IN_PROGRESS'
                          ? 'Resume Task'
                          : 'Start Practice'}
                    </button>
                    <button
                      onClick={() => handleMessageTeacher(task.teacher_user_id)}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                      title="Ask teacher a question"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY PROGRESS */}
      {section === 'progress' && (
        <div className="space-y-5">
          {!embedded && (
            <div>
              <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
                My Progress & Analytics
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time metrics computed strictly from your recorded attempts across tasks, aptitude, coding, and interviews.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Attempted</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalAttempted || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Correct Answers</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalCorrect || 0}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">Accuracy</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {summary.totalAttempted > 0 ? `${summary.overallAccuracy}%` : '—'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wide">Completed Tasks</p>
              <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {summary.completedTasks || 0} / {summary.totalAssignments || 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-0.5 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600" /> Progress Over Time
              </h3>
              <p className="text-xs text-slate-500 mb-4">Questions attempted & accuracy by day</p>
              {overview?.weeklyProgress?.length > 0 ? (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={overview.weeklyProgress}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="date" fontSize={11} stroke="#64748b" />
                      <YAxis fontSize={11} stroke="#64748b" />
                      <Tooltip />
                      <Line type="monotone" dataKey="attempted" name="Attempted" stroke="#6366f1" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="accuracy" name="Accuracy (%)" stroke="#10b981" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-52 flex items-center justify-center text-xs text-slate-400 text-center px-4">
                  Complete practice questions to populate your progress timeline.
                </div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-0.5">Topic-Wise Performance</h3>
              <p className="text-xs text-slate-500 mb-4">Accuracy (%) per practiced topic</p>
              {overview?.topicBreakdown?.length > 0 ? (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.topicBreakdown.slice(0, 8)}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="topic" fontSize={10} stroke="#64748b" />
                      <YAxis domain={[0, 100]} fontSize={11} stroke="#64748b" />
                      <Tooltip />
                      <Bar dataKey="accuracy" name="Accuracy (%)" fill="#5145E5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-52 flex items-center justify-center text-xs text-slate-400 text-center px-4">
                  No topic attempts recorded yet.
                </div>
              )}
            </div>
          </div>

          {/* Weak & Strong Topics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3">
              <h3 className="font-bold text-sm text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Weak Topics (&lt; 70% Accuracy)
              </h3>
              {overview?.weakTopics?.length > 0 ? (
                <div className="space-y-2">
                  {overview.weakTopics.map((w) => (
                    <div key={w.topic} className="flex items-center justify-between p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-800/30 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{w.topic}</span>
                      <span className="font-bold text-rose-700 dark:text-rose-300">
                        {w.accuracy}% ({w.correct}/{w.attempted})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No weak topics detected yet from your recorded attempts.</p>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3">
              <h3 className="font-bold text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Strong Topics (&ge; 75% Accuracy)
              </h3>
              {overview?.strongTopics?.length > 0 ? (
                <div className="space-y-2">
                  {overview.strongTopics.map((st) => (
                    <div key={st.topic} className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/30 text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{st.topic}</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-300">
                        {st.accuracy}% ({st.correct}/{st.attempted})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Keep practicing to build verified strong topics.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AI STUDY ASSISTANT, RECOMMENDATIONS & LEARNING PLANS */}
      {section === 'ai-assistant' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {!embedded ? (
              <div>
                <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
                  <Bot className="w-7 h-7 text-indigo-600" /> AI Study Assistant
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ask for concept explanations, hints, step-by-step solutions, and personalized weak-topic recommendations.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Grounded exclusively in your recorded practice attempts and teacher-approved learning plans.
              </p>
            )}
            <button
              onClick={handleRunSelfAnalysis}
              disabled={analyzing}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs w-fit transition-colors"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Refresh AI Analysis
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Interactive Assistant */}
            <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs space-y-4">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'EXPLAIN', label: 'Explain Concept' },
                  { id: 'WRONG_ANSWER', label: 'Explain Mistake' },
                  { id: 'HINT', label: 'Get Hint' },
                  { id: 'STEP_BY_STEP', label: 'Step-by-Step' },
                  { id: 'PRACTICE', label: 'Practice Question' }
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setAssistantMode(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                      assistantMode === m.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {overview?.weakTopics?.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="font-bold text-slate-500">Weak topics:</span>
                  {overview.weakTopics.slice(0, 4).map((w) => (
                    <button
                      key={w.topic}
                      onClick={() => setAssistantPrompt(`Help me revise ${w.topic}. My current accuracy is ${w.accuracy}%.`)}
                      className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/40 font-semibold hover:bg-rose-100 transition-colors"
                    >
                      Revise {w.topic} ({w.accuracy}%)
                    </button>
                  ))}
                </div>
              )}

              <div className="min-h-[260px] max-h-[380px] overflow-y-auto p-4 rounded-xl bg-slate-50 dark:bg-[#080c14] border border-slate-200 dark:border-white/10 space-y-3">
                {assistantMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-1.5">
                    <Bot className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="text-xs font-semibold text-slate-500">
                      Ask about DSA, DBMS, OS, CN, OOPS, Aptitude, or interview prep.
                    </p>
                  </div>
                ) : (
                  assistantMessages.map((m, idx) => (
                    <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100'
                      }`}>
                        {m.text}
                      </div>
                    </div>
                  ))
                )}
                {assistantLoading && (
                  <div className="flex items-center gap-2 text-xs text-indigo-600">
                    <Loader2 className="w-4 h-4 animate-spin" /> Thinking...
                  </div>
                )}
              </div>

              <form onSubmit={handleAskAssistant} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ask your AI Study Assistant..."
                  value={assistantPrompt}
                  onChange={(e) => setAssistantPrompt(e.target.value)}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={assistantLoading || !assistantPrompt.trim()}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" /> Ask
                </button>
              </form>
            </div>

            {/* Side Panel: Personalized Recommendations & Learning Plans */}
            <div className="lg:col-span-5 space-y-5">
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs space-y-3">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" /> Personalized Recommendations
                </h3>
                {overview?.aiRecommendations?.length > 0 ? (
                  <div className="space-y-2.5">
                    {overview.aiRecommendations.map((rec) => (
                      <div key={rec.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-slate-900 dark:text-white">{rec.title}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 shrink-0">
                            {rec.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{rec.reason}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Attempt practice questions and click <strong>Refresh AI Analysis</strong> to receive evidence-based recommendations.
                  </p>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs space-y-3">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-emerald-600" /> Approved Learning Plans
                </h3>
                {overview?.learningPlans?.length > 0 ? (
                  <div className="space-y-3">
                    {overview.learningPlans.map((plan) => (
                      <div key={plan.id} className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/15 border border-emerald-200/80 dark:border-emerald-800/30 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-xs text-slate-900 dark:text-white">{plan.title}</h4>
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            {plan.plan_type}
                          </span>
                        </div>
                        {(plan.steps || []).map((st, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleTogglePlanStep(plan, idx)}
                            className="w-full text-left p-2.5 rounded-lg bg-white dark:bg-slate-900/70 border border-emerald-200/60 dark:border-white/10 flex items-start gap-2 text-xs hover:border-emerald-400 transition-colors"
                          >
                            {st.completed
                              ? <CheckSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              : <Square className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />}
                            <div>
                              <p className={`font-semibold ${st.completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'}`}>
                                {st.topic} • {st.practiceCount} qs ({st.difficulty})
                              </p>
                              <p className="text-[11px] text-slate-500">{st.checkpoint}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No teacher-approved learning plans yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TEACHER FEEDBACK */}
      {section === 'feedback' && (
        <div className="space-y-5">
          {!embedded && (
            <div>
              <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
                Teacher Feedback & Mentorship
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review personalized feedback, weak topics, study materials, and goals from your teachers.
              </p>
            </div>
          )}

          {feedbackList.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
              <Award className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <p className="font-bold text-sm text-slate-700 dark:text-slate-200">No teacher feedback yet</p>
              <p className="text-xs text-slate-500 mt-1">Once your teacher reviews your task submissions, their feedback will appear here.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {feedbackList.map((fb) => (
                <div key={fb.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-xs space-y-3">
                  <div className="flex items-start justify-between flex-wrap gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{fb.teacher_name}</span>
                        {fb.assignment_title && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                            Re: {fb.assignment_title}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{new Date(fb.created_at).toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={fb.follow_through_status}
                        onChange={(e) => handleUpdateFollowThrough(fb.id, e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        <option value="PENDING">Goal: Pending</option>
                        <option value="IN_PROGRESS">Goal: In Progress</option>
                        <option value="COMPLETED">Goal: Completed</option>
                      </select>
                      <button
                        onClick={() => handleMessageTeacher(fb.teacher_user_id)}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Reply in Chat
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-50 dark:bg-white/[0.03] p-4 rounded-xl">
                    {fb.feedback_text}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    {Array.isArray(fb.weak_topics) && fb.weak_topics.length > 0 && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-800/40">
                        <p className="font-bold text-rose-700 dark:text-rose-300 mb-1">Suggested Topics</p>
                        <p className="text-rose-900 dark:text-rose-200">{fb.weak_topics.join(', ')}</p>
                      </div>
                    )}
                    {Array.isArray(fb.recommended_materials) && fb.recommended_materials.length > 0 && (
                      <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/40">
                        <p className="font-bold text-blue-700 dark:text-blue-300 mb-1">Study Materials</p>
                        <p className="text-blue-900 dark:text-blue-200">{fb.recommended_materials.join(', ')}</p>
                      </div>
                    )}
                    {fb.improvement_goals && (
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40">
                        <p className="font-bold text-emerald-700 dark:text-emerald-300 mb-1">Improvement Goals</p>
                        <p className="text-emerald-900 dark:text-emerald-200">{fb.improvement_goals}</p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeAssignmentId && (
        <TaskPracticeModal
          assignmentId={activeAssignmentId}
          onClose={() => setActiveAssignmentId(null)}
          onCompleted={() => loadAll(false)}
        />
      )}
    </div>
  );
}
