import React, { useState, useEffect } from 'react';
import {
  ArrowLeft, Sparkles, MessageSquare, CheckCircle2, XCircle,
  Loader2, Send, TrendingUp, AlertTriangle, Target, BookOpen
} from 'lucide-react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import apiClient from '../../services/apiClient';

export default function TeacherStudentProfile({
  studentId,
  students = [],
  onSelectStudentId,
  onBack,
  onMessageStudent,
  onAssignPractice
}) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [subTab, setSubTab] = useState('overview');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Feedback form
  const [feedbackText, setFeedbackText] = useState('');
  const [weakTopicsInput, setWeakTopicsInput] = useState('');
  const [materialsInput, setMaterialsInput] = useState('');
  const [goalsInput, setGoalsInput] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // AI Analysis
  const [analyzing, setAnalyzing] = useState(false);
  const [reviewingRecId, setReviewingRecId] = useState(null);

  const loadStudentData = async (sid) => {
    if (!sid) return;
    try {
      setLoading(true);
      setError('');
      const res = await apiClient.get(`/mentorship/teacher/students/${sid}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (studentId) loadStudentData(studentId);
  }, [studentId]);

  const handleSendFeedback = async (e) => {
    e.preventDefault();
    if (!feedbackText.trim() || !studentId) return;
    try {
      setSubmittingFeedback(true);
      setError('');
      await apiClient.post('/mentorship/feedback', {
        studentId,
        feedbackText: feedbackText.trim(),
        weakTopics: weakTopicsInput.split(',').map((s) => s.trim()).filter(Boolean),
        recommendedMaterials: materialsInput.split(',').map((s) => s.trim()).filter(Boolean),
        improvementGoals: goalsInput.trim()
      });
      setFeedbackText('');
      setWeakTopicsInput('');
      setMaterialsInput('');
      setGoalsInput('');
      setSuccess('Personalized feedback sent to student!');
      await loadStudentData(studentId);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    if (!studentId) return;
    try {
      setAnalyzing(true);
      setError('');
      const res = await apiClient.post(`/mentorship/ai/analyze/${studentId}`, {});
      if (!res.hasData) {
        setError(res.message);
      } else {
        setSuccess('AI weak-topic analysis and draft learning plan generated from real attempts!');
        await loadStudentData(studentId);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRecAction = async (rec, action, assignNow = false) => {
    try {
      setReviewingRecId(rec.id);
      setError('');
      await apiClient.patch(`/mentorship/ai/recommendations/${rec.id}`, {
        status: action,
        assignNow
      });
      setSuccess(assignNow ? `Approved & assigned "${rec.title}" as an official task!` : `Recommendation ${action.toLowerCase()}.`);
      await loadStudentData(studentId);
    } catch (err) {
      setError(err.message);
    } finally {
      setReviewingRecId(null);
    }
  };

  const handlePlanAction = async (plan, status) => {
    try {
      await apiClient.patch(`/mentorship/ai/learning-plans/${plan.id}`, { status });
      setSuccess(`Learning plan ${status.toLowerCase()}.`);
      await loadStudentData(studentId);
    } catch (err) {
      setError(err.message);
    }
  };

  if (!studentId) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">Student Performance Monitor</h2>
        <p className="text-xs text-slate-500">Select a connected student to inspect detailed task history, question attempts, accuracy, weak topics, and AI recommendations.</p>
        {students.length === 0 ? (
          <div className="p-10 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-500">
            No connected students yet. Create a class and share your invite code first.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {students.map((s) => (
              <button
                key={s.user_id}
                onClick={() => onSelectStudentId && onSelectStudentId(s.user_id)}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 hover:border-violet-400 text-left space-y-1.5 shadow-xs"
              >
                <p className="font-bold text-sm text-slate-900 dark:text-white">{s.full_name}</p>
                <p className="text-[11px] text-slate-500">{s.email}</p>
                <p className="text-xs font-semibold text-violet-600">
                  {s.questions_attempted || 0} attempted • {s.accuracy_percent != null ? `${s.accuracy_percent}% acc` : 'No attempts yet'}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="py-16 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-violet-600" /></div>
    );
  }

  const student = data?.student || {};
  const metrics = data?.metrics || {};
  const summary = metrics.summary || {};

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        {onBack ? (
          <button onClick={onBack} className="text-xs font-bold text-violet-600 hover:underline flex items-center gap-1">
            <ArrowLeft className="w-4 h-4" /> Back to Students
          </button>
        ) : <div />}

        {students.length > 1 && onSelectStudentId && (
          <select
            value={studentId}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            {students.map((s) => (
              <option key={s.user_id} value={s.user_id}>{s.full_name} ({s.email})</option>
            ))}
          </select>
        )}
      </div>

      {success && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 text-xs font-semibold text-emerald-700">
          {success}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Profile Header */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-violet-50 to-indigo-50 dark:from-violet-950/20 dark:to-indigo-950/20 border border-violet-200 dark:border-violet-800/40 flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-violet-600 text-white font-black text-xl flex items-center justify-center">
            {student.full_name?.charAt(0) || 'S'}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-2xl font-black text-slate-900 dark:text-white">{student.full_name}</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                data?.trajectory === 'IMPROVING' ? 'bg-emerald-100 text-emerald-700' :
                data?.trajectory === 'NEEDS_SUPPORT' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'
              }`}>
                {data?.trajectory === 'IMPROVING' ? 'Improving' :
                 data?.trajectory === 'NEEDS_SUPPORT' ? 'Needs Support' :
                 data?.trajectory === 'STEADY' ? 'Steady Progress' : 'Baseline Building'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {student.email} • Classes: {(data?.classes || []).map((c) => c.name).join(', ') || 'Direct Mentorship'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleRunAiAnalysis}
            disabled={analyzing}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Run AI Analysis
          </button>
          {onAssignPractice && (
            <button
              onClick={() => onAssignPractice({
                studentId,
                topic: metrics.weakTopics?.[0]?.topic || 'Data Structures & Algorithms',
                title: `${student.full_name?.split(' ')[0] || 'Student'} Targeted Practice`
              })}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
            >
              Assign Practice
            </button>
          )}
          {onMessageStudent && (
            <button
              onClick={() => onMessageStudent(studentId)}
              className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs font-bold flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-600" /> Message
            </button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Questions Attempted</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{summary.totalAttempted || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <p className="text-[10px] font-bold text-emerald-600 uppercase">Correct / Incorrect</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.totalCorrect || 0} <span className="text-sm text-rose-500">/ {summary.totalIncorrect || 0}</span>
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <p className="text-[10px] font-bold text-violet-600 uppercase">Overall Accuracy</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.totalAttempted > 0 ? `${summary.overallAccuracy}%` : '—'}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <p className="text-[10px] font-bold text-blue-600 uppercase">Tasks Completed</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.completedTasks || 0} / {summary.totalAssignments || 0}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <p className="text-[10px] font-bold text-amber-600 uppercase">Interviews</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {summary.totalInterviews || 0}
            {summary.avgInterviewScore != null ? <span className="text-xs text-slate-500"> ({summary.avgInterviewScore}%)</span> : ''}
          </p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2 overflow-x-auto">
        {[
          { id: 'overview', label: 'Overview & Charts' },
          { id: 'tasks', label: `Daily Tasks (${data?.taskHistory?.length || 0})` },
          { id: 'attempts', label: `Question Attempts (${data?.questionAttempts?.length || 0})` },
          { id: 'feedback', label: `Feedback (${data?.feedback?.length || 0})` },
          { id: 'ai', label: `AI Recommendations (${data?.aiRecommendations?.length || 0})` },
          { id: 'interviews', label: `Interviews (${metrics.interviews?.length || 0})` }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${
              subTab === t.id ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SUBTAB: OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-3">Questions Attempted Per Day & Accuracy</h3>
              {metrics.dailyHistory?.length > 0 ? (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={metrics.dailyHistory}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="date" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Line type="monotone" dataKey="attempted" name="Attempted" stroke="#6366f1" strokeWidth={2.5} />
                      <Line type="monotone" dataKey="accuracy" name="Accuracy (%)" stroke="#10b981" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-xs text-slate-400">No daily question attempts recorded yet.</p>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-3">Topic-Wise Accuracy</h3>
              {metrics.topicBreakdown?.length > 0 ? (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.topicBreakdown}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="topic" fontSize={10} />
                      <YAxis domain={[0, 100]} fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="accuracy" name="Accuracy (%)" fill="#7c3aed" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-xs text-slate-400">No topic metrics recorded yet.</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 space-y-2">
              <h4 className="font-bold text-sm text-rose-800 dark:text-rose-300">Weak Topics (&lt; 70% Accuracy)</h4>
              {metrics.weakTopics?.length > 0 ? (
                metrics.weakTopics.map((w) => (
                  <div key={w.topic} className="flex justify-between text-xs p-2 rounded-lg bg-white/70 dark:bg-black/20">
                    <span className="font-bold">{w.topic}</span>
                    <span className="text-rose-600 font-bold">{w.accuracy}% ({w.correct}/{w.attempted})</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">No weak topics detected yet.</p>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 space-y-2">
              <h4 className="font-bold text-sm text-emerald-800 dark:text-emerald-300">Strong Topics (&ge; 75% Accuracy)</h4>
              {metrics.strongTopics?.length > 0 ? (
                metrics.strongTopics.map((st) => (
                  <div key={st.topic} className="flex justify-between text-xs p-2 rounded-lg bg-white/70 dark:bg-black/20">
                    <span className="font-bold">{st.topic}</span>
                    <span className="text-emerald-600 font-bold">{st.accuracy}% ({st.correct}/{st.attempted})</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">No strong topics recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB: TASKS */}
      {subTab === 'tasks' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
              <tr>
                <th className="p-3.5">Task</th>
                <th className="p-3.5">Topic / Difficulty</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-center">Attempted</th>
                <th className="p-3.5 text-center">Correct / Wrong</th>
                <th className="p-3.5 text-center">Accuracy</th>
                <th className="p-3.5">Submitted At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(data?.taskHistory || []).map((t) => (
                <tr key={t.id}>
                  <td className="p-3.5 font-bold text-slate-900 dark:text-white">{t.title}</td>
                  <td className="p-3.5">{t.topic} • {t.difficulty}</td>
                  <td className="p-3.5 font-bold">{t.status}</td>
                  <td className="p-3.5 text-center">{t.attempted_count}/{t.assigned_questions_count}</td>
                  <td className="p-3.5 text-center">{t.correct_count} / {t.incorrect_count}</td>
                  <td className="p-3.5 text-center font-bold text-violet-600">
                    {t.attempted_count > 0 ? `${Math.round(t.accuracy_percent)}%` : '—'}
                  </td>
                  <td className="p-3.5 text-slate-500">{t.submitted_at ? new Date(t.submitted_at).toLocaleString() : '—'}</td>
                </tr>
              ))}
              {(!data?.taskHistory || data.taskHistory.length === 0) && (
                <tr><td colSpan="7" className="p-8 text-center text-slate-400">No tasks assigned to this student yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUBTAB: INDIVIDUAL QUESTION ATTEMPTS */}
      {subTab === 'attempts' && (
        <div className="space-y-3">
          {(data?.questionAttempts || []).map((qa) => (
            <div key={qa.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold text-violet-600">{qa.assignment_title} • {qa.topic} ({qa.difficulty})</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  qa.evaluation_status === 'CORRECT' ? 'bg-emerald-100 text-emerald-700' :
                  qa.evaluation_status === 'PARTIAL' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                }`}>
                  {qa.evaluation_status} ({Math.round(qa.score_percent)}%)
                </span>
              </div>
              <p className="font-semibold text-slate-900 dark:text-white">{qa.question_text}</p>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 space-y-1">
                <p><strong>Student Answer:</strong> {qa.submitted_answer || qa.submitted_code || '—'}</p>
                {qa.correct_answer && <p><strong>Expected Answer:</strong> {qa.correct_answer}</p>}
                {qa.ai_feedback && <p className="text-slate-500"><strong>Evaluation:</strong> {qa.ai_feedback}</p>}
              </div>
              <p className="text-[10px] text-slate-400">Attempt #{qa.attempt_number} • {qa.time_spent_seconds}s • {new Date(qa.attempted_at).toLocaleString()}</p>
            </div>
          ))}
          {(!data?.questionAttempts || data.questionAttempts.length === 0) && (
            <div className="p-10 text-center rounded-2xl bg-white dark:bg-slate-900 border text-xs text-slate-400">
              No individual question attempts recorded yet.
            </div>
          )}
        </div>
      )}

      {/* SUBTAB: FEEDBACK */}
      {subTab === 'feedback' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSendFeedback} className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3 text-xs h-fit">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Send New Teacher Feedback</h4>
            <textarea
              rows={4}
              required
              placeholder="Write personalized performance feedback..."
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            />
            <input
              type="text"
              placeholder="Weak topics (comma-separated, e.g. SQL Joins, Normalization)"
              value={weakTopicsInput}
              onChange={(e) => setWeakTopicsInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            />
            <input
              type="text"
              placeholder="Recommended study materials (comma-separated)"
              value={materialsInput}
              onChange={(e) => setMaterialsInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            />
            <input
              type="text"
              placeholder="Improvement goal (e.g. Reach 80% accuracy in DBMS this week)"
              value={goalsInput}
              onChange={(e) => setGoalsInput(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            />
            <button
              type="submit"
              disabled={submittingFeedback}
              className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold flex items-center justify-center gap-1.5"
            >
              {submittingFeedback ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send Feedback
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {(data?.feedback || []).map((fb) => (
              <div key={fb.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900 dark:text-white">{new Date(fb.created_at).toLocaleString()}</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700">
                    Follow-through: {fb.follow_through_status}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{fb.feedback_text}</p>
                {fb.improvement_goals && <p className="text-emerald-700 font-semibold">Goal: {fb.improvement_goals}</p>}
              </div>
            ))}
            {(!data?.feedback || data.feedback.length === 0) && (
              <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border text-xs text-slate-400">
                No feedback sent to this student yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB: AI RECOMMENDATIONS & PLANS */}
      {subTab === 'ai' && (
        <div className="space-y-4">
          {(data?.aiRecommendations || []).map((rec) => (
            <div key={rec.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3 text-xs">
              <div className="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700">
                    {rec.topic} • {rec.recommended_count} questions • {rec.difficulty}
                  </span>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-1.5">{rec.title}</h4>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">{rec.reason}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                  {rec.status}
                </span>
              </div>

              {rec.status === 'PENDING_REVIEW' && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5">
                  <button
                    disabled={reviewingRecId === rec.id}
                    onClick={() => handleRecAction(rec, 'APPROVED', true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    Approve & Assign as Official Task
                  </button>
                  <button
                    disabled={reviewingRecId === rec.id}
                    onClick={() => handleRecAction(rec, 'APPROVED', false)}
                    className="px-3.5 py-1.5 rounded-xl bg-violet-50 text-violet-700 font-bold"
                  >
                    Approve Only
                  </button>
                  <button
                    disabled={reviewingRecId === rec.id}
                    onClick={() => handleRecAction(rec, 'REJECTED', false)}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 font-bold"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}

          {(data?.learningPlans || []).map((plan) => (
            <div key={plan.id} className="p-5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-800/40 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">{plan.title} ({plan.plan_type})</h4>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">{plan.status}</span>
                  {plan.status === 'DRAFT' && (
                    <button
                      onClick={() => handlePlanAction(plan, 'ACTIVE')}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                    >
                      Approve Plan
                    </button>
                  )}
                </div>
              </div>
              {(plan.steps || []).map((st, idx) => (
                <div key={idx} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                  <span className="font-bold">{st.order}. {st.topic}</span> — {st.practiceCount} {st.difficulty} questions • Checkpoint: {st.checkpoint}
                </div>
              ))}
            </div>
          ))}

          {(!data?.aiRecommendations?.length && !data?.learningPlans?.length) && (
            <div className="p-10 text-center rounded-2xl bg-white dark:bg-slate-900 border text-xs text-slate-500">
              Click "Run AI Analysis" above to generate data-backed recommendations and learning plans from this student’s recorded attempts.
            </div>
          )}
        </div>
      )}

      {/* SUBTAB: INTERVIEWS */}
      {subTab === 'interviews' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
              <tr>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Role</th>
                <th className="p-3.5">Difficulty</th>
                <th className="p-3.5 text-center">Score</th>
                <th className="p-3.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(metrics.interviews || []).map((iss) => (
                <tr key={iss.id}>
                  <td className="p-3.5 font-bold">{iss.category}</td>
                  <td className="p-3.5">{iss.role}</td>
                  <td className="p-3.5">{iss.difficulty}</td>
                  <td className="p-3.5 text-center font-bold text-violet-600">{iss.overall_score != null ? `${Math.round(iss.overall_score)}%` : '—'}</td>
                  <td className="p-3.5 text-slate-500">{new Date(iss.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
              {(!metrics.interviews || metrics.interviews.length === 0) && (
                <tr><td colSpan="5" className="p-8 text-center text-slate-400">No interview sessions recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
