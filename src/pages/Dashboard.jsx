import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useInterview } from '../context/InterviewContext';
import {
  Play, Award, Clock, TrendingUp, CheckCircle2, Sparkles,
  ChevronRight, Layers, Plus, BookOpen, MessageSquare, Target
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';
import apiClient from '../services/apiClient';
import TaskPracticeModal from '../components/mentorship/TaskPracticeModal';
import StudentConnectionsCard from '../components/mentorship/StudentConnectionsCard';

export default function Dashboard({ onNavigate, onSelectSessionReport }) {
  const { user } = useAuth();
  const { pastSessions } = useInterview();

  const [mentorshipOverview, setMentorshipOverview] = useState(null);
  const [activeTaskId, setActiveTaskId] = useState(null);

  const loadMentorship = async () => {
    try {
      const ov = await apiClient.get('/mentorship/student/overview');
      setMentorshipOverview(ov);
    } catch (_) {}
  };

  useEffect(() => {
    if (user) loadMentorship();
  }, [user?.id]);

  // --- Authoritative Interview Metrics ---
  const completedSessions = pastSessions.filter(
    (s) => s.status === 'COMPLETED' || (s.overall_score != null && s.status !== 'ABANDONED')
  );
  const totalCompleted = completedSessions.length;

  const avgScore = totalCompleted > 0
    ? (completedSessions.reduce((sum, s) => sum + parseFloat(s.overall_score), 0) / totalCompleted).toFixed(1)
    : null;

  const totalMinutes = completedSessions.reduce((sum, s) => sum + (s.duration_minutes || 0), 0);
  const categoriesList = [...new Set(completedSessions.map((s) => s.category || s.role).filter(Boolean))].slice(0, 3);

  const chartData = pastSessions.slice(0, 8).reverse().map((sess, i) => ({
    name: `S${i + 1}`,
    score: sess.overall_score != null ? parseFloat(sess.overall_score) : null,
    date: sess.created_at
      ? new Date(sess.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : `Session ${i + 1}`
  })).filter((d) => d.score != null);

  const mSummary = mentorshipOverview?.summary || {};
  const todaysTasks = mentorshipOverview?.todaysTasks || [];
  const latestFeedback = mentorshipOverview?.feedback || [];
  const aiRecs = mentorshipOverview?.aiRecommendations || [];
  const hasConnectedTeacher = (mentorshipOverview?.connections || []).some((c) => c.status === 'APPROVED');

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Welcome Banner */}
      <div className="relative rounded-3xl p-6 lg:p-8 bg-gradient-to-br from-indigo-50 via-purple-50 to-pink-50 dark:from-indigo-950/40 dark:via-purple-950/30 dark:to-slate-900 border border-indigo-200 dark:border-indigo-500/20 overflow-hidden shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> InterviewIQ Learning & Mentorship Hub
            </div>
            <h1 className="text-2xl lg:text-4xl font-black text-slate-900 dark:text-white font-['Outfit'] tracking-tight">
              Welcome back, <span className="gradient-text">{user?.name || user?.full_name || 'Student'}</span>!
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed font-medium">
              {mSummary.totalAttempted > 0
                ? <>You have attempted <span className="font-bold text-indigo-600 dark:text-indigo-400">{mSummary.totalAttempted}</span> practice questions with <span className="font-bold text-emerald-600 dark:text-emerald-400">{mSummary.overallAccuracy}%</span> accuracy.</>
                : avgScore
                  ? <>Your overall average mock interview score is <span className="font-bold text-indigo-600 dark:text-indigo-400">{avgScore}%</span>.</>
                  : 'Complete your teacher-assigned daily tasks or start an AI mock interview to track your progress.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <button
              onClick={() => onNavigate('student-learning', { tab: 'tasks' })}
              className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-bold text-sm hover:bg-indigo-50"
            >
              <BookOpen className="w-4 h-4" />
              <span>Daily Tasks ({todaysTasks.length})</span>
            </button>
            <button
              onClick={() => onNavigate('new-interview')}
              className="flex items-center gap-2.5 px-6 py-3 rounded-2xl glow-btn text-white font-black text-sm shadow-xl hover:scale-[1.02] transition-all"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Start Interview</span>
            </button>
          </div>
        </div>
      </div>

      {/* Real Mentorship & Practice Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-500/30 shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <p className="text-xs font-bold text-violet-600 dark:text-violet-400 uppercase tracking-wide">Task Accuracy</p>
            <Target className="w-4 h-4 text-violet-600" />
          </div>
          <h3 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
            {mSummary.totalAttempted > 0 ? `${mSummary.overallAccuracy}%` : '—'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {mSummary.totalCorrect || 0} correct / {mSummary.totalAttempted || 0} attempted
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-500/30 shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Tasks Completed</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <h3 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
            {mSummary.completedTasks || 0} <span className="text-sm font-semibold text-slate-500">/ {mSummary.totalAssignments || 0}</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {mSummary.pendingTasks || 0} pending • {mSummary.overdueTasks || 0} overdue
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-500/30 shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <p className="text-xs font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wide">Mock Interviews</p>
            <Award className="w-4 h-4 text-cyan-600" />
          </div>
          <h3 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">
            {avgScore != null ? `${avgScore}%` : totalCompleted}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {totalCompleted > 0 ? `${totalCompleted} completed (${categoriesList.join(', ') || 'General'})` : 'No interviews completed yet'}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-500/30 shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <p className="text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wide">Practice Time</p>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <h3 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit']">{totalMinutes}m</h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Across completed interview sessions
          </p>
        </div>
      </div>

      {/* Teacher Connection Prompt (shown prominently if student hasn't joined a class yet) */}
      {!hasConnectedTeacher && (
        <StudentConnectionsCard onMessageTeacher={(teacherId) => onNavigate('student-communication', { tab: 'messages', teacherId })} />
      )}

      {/* Today's Assigned Tasks & Feedback / AI Recs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-lg text-slate-900 dark:text-white font-['Outfit']">Today’s Assigned Tasks</h3>
              <p className="text-xs text-slate-500">Tasks assigned by your connected teacher</p>
            </div>
            <button onClick={() => onNavigate('student-learning', { tab: 'tasks' })} className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1">
              View All <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {todaysTasks.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-dashed border-slate-200 dark:border-white/10">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {hasConnectedTeacher ? 'No active daily tasks assigned right now.' : 'Join a teacher’s class to receive daily tasks.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {todaysTasks.slice(0, 4).map((t) => (
                <div key={t.id} className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{t.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t.topic} • {t.difficulty} • {t.attempted_count}/{t.assigned_questions_count} attempted • By {t.teacher_name}
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveTaskId(t.assignment_id)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                  >
                    {t.status === 'COMPLETED' ? 'Review' : t.status === 'IN_PROGRESS' ? 'Resume' : 'Start'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Teacher Feedback Preview */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white font-['Outfit']">Latest Teacher Feedback</h3>
              <button onClick={() => onNavigate('student-learning', { tab: 'feedback' })} className="text-xs font-bold text-indigo-600 hover:underline">
                View All
              </button>
            </div>
            {latestFeedback.length === 0 ? (
              <p className="text-xs text-slate-500">No teacher feedback recorded yet.</p>
            ) : (
              latestFeedback.slice(0, 2).map((fb) => (
                <div key={fb.id} className="p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-slate-900 dark:text-white">
                    <span>{fb.teacher_name}</span>
                    <span className="text-[10px] text-slate-400">{new Date(fb.created_at).toLocaleDateString()}</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 line-clamp-2">{fb.feedback_text}</p>
                </div>
              ))
            )}
          </div>

          {/* AI Recommendations Preview */}
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white font-['Outfit']">AI Learning Recommendations</h3>
              <button onClick={() => onNavigate('student-learning', { tab: 'assistant' })} className="text-xs font-bold text-violet-600 hover:underline">
                Details
              </button>
            </div>
            {aiRecs.length === 0 ? (
              <p className="text-xs text-slate-500">Attempt questions to unlock personalized weak-topic recommendations.</p>
            ) : (
              aiRecs.slice(0, 2).map((r) => (
                <div key={r.id} className="p-3.5 rounded-2xl bg-violet-50/60 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/40 text-xs space-y-1">
                  <p className="font-bold text-slate-900 dark:text-white">{r.title}</p>
                  <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{r.reason}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Interview Score Progression Chart */}
      {chartData.length >= 2 && (
        <div className="rounded-3xl p-6 bg-gradient-to-br from-indigo-50/70 via-purple-50/30 to-blue-50/70 dark:bg-slate-900/40 border border-indigo-200 dark:border-indigo-500/20 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="font-extrabold text-lg text-slate-900 dark:text-white font-['Outfit']">Interview Score Progression</h3>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Your interview performance trajectory over time</p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="scoreColor" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis domain={[0, 10]} stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff' }} />
                <Area type="monotone" dataKey="score" stroke="#6366f1" strokeWidth={3} fillOpacity={1} fill="url(#scoreColor)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Recent Interviews */}
      <div className="rounded-3xl p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-lg text-slate-900 dark:text-white font-['Outfit']">Recent Mock Interviews</h3>
            <p className="text-xs text-slate-500">Click any session to view the AI evaluation</p>
          </div>
          <button onClick={() => onNavigate('history')} className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1">
            View All <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-3">
          {pastSessions.slice(0, 4).map((sess) => (
            <div
              key={sess.id}
              onClick={() => { onSelectSessionReport(sess); onNavigate('report'); }}
              className="p-4 rounded-2xl bg-slate-50/70 dark:bg-white/5 hover:bg-indigo-50/60 dark:hover:bg-indigo-900/20 border border-slate-200 dark:border-white/10 transition-all flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 rounded-xl bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 font-black text-sm flex items-center justify-center">
                  {sess.overall_score != null ? parseFloat(sess.overall_score).toFixed(1) : '—'}
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">{sess.role || sess.category || 'Interview Session'}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{sess.difficulty} • {sess.created_at ? new Date(sess.created_at).toLocaleDateString() : 'Recent'}</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </div>
          ))}
          {pastSessions.length === 0 && (
            <div className="text-center py-6">
              <p className="text-slate-500 text-xs">No interview history yet.</p>
              <button onClick={() => onNavigate('new-interview')} className="mt-2 text-xs font-bold text-indigo-600 hover:underline inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Start your first interview
              </button>
            </div>
          )}
        </div>
      </div>

      {activeTaskId && (
        <TaskPracticeModal
          assignmentId={activeTaskId}
          onClose={() => setActiveTaskId(null)}
          onCompleted={() => loadMentorship()}
        />
      )}
    </div>
  );
}
