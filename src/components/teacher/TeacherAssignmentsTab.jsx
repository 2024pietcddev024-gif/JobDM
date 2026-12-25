import React, { useState, useEffect } from 'react';
import {
  Plus, Calendar, Users, CheckCircle2, Clock, AlertCircle, Edit2,
  Lock, Send, Loader2, Eye, Sparkles, X, BookOpen
} from 'lucide-react';
import apiClient from '../../services/apiClient';

const TOPICS = [
  'Data Structures & Algorithms',
  'Programming',
  'C++',
  'Java',
  'Python',
  'DBMS',
  'Operating Systems',
  'Computer Networks',
  'OOPS',
  'Aptitude',
  'Logical Reasoning',
  'Quantitative Aptitude',
  'Verbal Ability',
  'Technical Interview',
  'HR Interview',
  'System Design'
];

export default function TeacherAssignmentsTab({
  classes = [],
  students = [],
  defaultKind = 'DAILY_TASK',
  prefillDraft = null,
  onInspectStudent,
  onClearPrefill
}) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Create/Assign Form Modal
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState('Data Structures & Algorithms');
  const [subtopicsInput, setSubtopicsInput] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState('Medium');
  const [questionType, setQuestionType] = useState('MCQ');
  const [taskKind, setTaskKind] = useState(defaultKind);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16));
  const [instructions, setInstructions] = useState('');
  const [referenceMaterial, setReferenceMaterial] = useState('');
  const [targetType, setTargetType] = useState('CLASS');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [publishStatus, setPublishStatus] = useState('PUBLISHED');

  // Detail & Review Drawer
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [extendDueDate, setExtendDueDate] = useState('');
  const [feedbackStudentId, setFeedbackStudentId] = useState('');
  const [feedbackText, setFeedbackText] = useState('');

  const loadAssignments = async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/mentorship/assignments');
      setAssignments(res.assignments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssignments();
  }, []);

  useEffect(() => {
    setTaskKind(defaultKind);
  }, [defaultKind]);

  useEffect(() => {
    if (classes.length > 0 && !selectedClassId) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes]);

  useEffect(() => {
    if (prefillDraft) {
      setTitle(prefillDraft.title || '');
      setTopic(prefillDraft.topic || 'Data Structures & Algorithms');
      setSubtopicsInput(Array.isArray(prefillDraft.subtopics) ? prefillDraft.subtopics.join(', ') : '');
      setDifficulty(prefillDraft.difficulty || 'Medium');
      setQuestionType(prefillDraft.questionType || 'MCQ');
      setQuestionCount(prefillDraft.questionCount || 5);
      setInstructions(prefillDraft.instructions || '');
      if (prefillDraft.studentId) {
        setTargetType('INDIVIDUAL');
        setSelectedStudentIds([prefillDraft.studentId]);
      }
      setShowCreate(true);
      if (onClearPrefill) onClearPrefill();
    }
  }, [prefillDraft]);

  const handleToggleStudent = (uid) => {
    setSelectedStudentIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateAssignment = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setError('');
      setSuccess('');
      await apiClient.post('/mentorship/assignments', {
        title: title.trim(),
        description,
        instructions,
        referenceMaterial,
        topic,
        subtopics: subtopicsInput.split(',').map((s) => s.trim()).filter(Boolean),
        difficulty,
        questionType,
        taskKind,
        questionCount: Number(questionCount),
        startDate,
        dueDate,
        status: publishStatus,
        targetType,
        classId: targetType === 'CLASS' ? selectedClassId : null,
        studentIds: targetType === 'CLASS' ? [] : selectedStudentIds
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setInstructions('');
      setReferenceMaterial('');
      setSuccess('Assignment created and delivered to students!');
      await loadAssignments();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleViewDetail = async (id) => {
    try {
      setDetailLoading(true);
      const res = await apiClient.get(`/mentorship/assignments/${id}`);
      setSelectedDetail(res);
      setExtendDueDate(res.assignment?.due_date ? new Date(res.assignment.due_date).toISOString().slice(0, 16) : '');
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleUpdateAssignment = async (id, patchBody) => {
    try {
      setSaving(true);
      await apiClient.patch(`/mentorship/assignments/${id}`, patchBody);
      setSuccess('Assignment updated.');
      await loadAssignments();
      if (selectedDetail?.assignment?.id === id) {
        await handleViewDetail(id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSendSubmissionFeedback = async (e) => {
    e.preventDefault();
    if (!feedbackStudentId || !feedbackText.trim() || !selectedDetail) return;
    try {
      setSaving(true);
      await apiClient.post('/mentorship/feedback', {
        studentId: feedbackStudentId,
        assignmentId: selectedDetail.assignment.id,
        feedbackText: feedbackText.trim()
      });
      setFeedbackStudentId('');
      setFeedbackText('');
      setSuccess('Feedback sent to student!');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const visibleAssignments = defaultKind === 'DAILY_TASK'
    ? assignments.filter((a) => a.task_kind === 'DAILY_TASK')
    : assignments;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">
            {defaultKind === 'DAILY_TASK' ? 'Daily Tasks' : 'Assignments Management'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create topic-specific practice tasks from the InterviewIQ question bank or AI generator and monitor completion.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-violet-500/20"
        >
          <Plus className="w-4 h-4" /> Create {defaultKind === 'DAILY_TASK' ? 'Daily Task' : 'Assignment'}
        </button>
      </div>

      {success && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-700/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {success}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-700/40 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Assignment Detail View */}
      {selectedDetail ? (
        <div className="space-y-5">
          <button
            onClick={() => setSelectedDetail(null)}
            className="text-xs font-bold text-violet-600 hover:underline"
          >
            ← Back to {defaultKind === 'DAILY_TASK' ? 'Daily Tasks' : 'Assignments'}
          </button>

          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-4">
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700">
                    {selectedDetail.assignment.topic} • {selectedDetail.assignment.difficulty}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                    {selectedDetail.assignment.status}
                  </span>
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2">
                  {selectedDetail.assignment.title}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{selectedDetail.assignment.description}</p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {selectedDetail.assignment.status === 'DRAFT' && (
                  <button
                    onClick={() => handleUpdateAssignment(selectedDetail.assignment.id, { status: 'PUBLISHED' })}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                  >
                    Publish Now
                  </button>
                )}
                {selectedDetail.assignment.status !== 'CLOSED' && (
                  <button
                    onClick={() => handleUpdateAssignment(selectedDetail.assignment.id, { status: 'CLOSED' })}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 text-xs font-bold hover:bg-rose-50"
                  >
                    Close Assignment
                  </button>
                )}
              </div>
            </div>

            {/* Extend Due Date */}
            <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-white/5">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Due Date:</label>
              <input
                type="datetime-local"
                value={extendDueDate}
                onChange={(e) => setExtendDueDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs"
              />
              <button
                onClick={() => handleUpdateAssignment(selectedDetail.assignment.id, { dueDate: extendDueDate })}
                disabled={saving}
                className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-bold"
              >
                Update Due Date
              </button>
            </div>
          </div>

          {/* Assigned Students Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-white/10 font-bold text-sm text-slate-900 dark:text-white">
              Assigned Students ({selectedDetail.students?.length || 0})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                  <tr>
                    <th className="p-3.5">Student</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-center">Attempted</th>
                    <th className="p-3.5 text-center">Correct</th>
                    <th className="p-3.5 text-center">Accuracy</th>
                    <th className="p-3.5">Submitted</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {(selectedDetail.students || []).map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                      <td className="p-3.5">
                        <p className="font-bold text-slate-900 dark:text-white">{st.student_name}</p>
                        <p className="text-[11px] text-slate-500">{st.student_email}</p>
                      </td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          st.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-700' :
                          st.status === 'OVERDUE' ? 'bg-rose-100 text-rose-700' :
                          st.status === 'IN_PROGRESS' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {st.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-center font-semibold">{st.attempted_count}/{st.assigned_questions_count}</td>
                      <td className="p-3.5 text-center font-semibold">{st.correct_count}</td>
                      <td className="p-3.5 text-center font-bold text-violet-600">
                        {st.attempted_count > 0 ? `${Math.round(st.accuracy_percent)}%` : '—'}
                      </td>
                      <td className="p-3.5 text-slate-500">
                        {st.submitted_at ? new Date(st.submitted_at).toLocaleString() : '—'}
                      </td>
                      <td className="p-3.5 text-right space-x-2">
                        {onInspectStudent && (
                          <button
                            onClick={() => onInspectStudent({ user_id: st.student_user_id, full_name: st.student_name, email: st.student_email })}
                            className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 font-bold hover:bg-violet-100"
                          >
                            Inspect
                          </button>
                        )}
                        <button
                          onClick={() => setFeedbackStudentId(st.student_user_id)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold hover:bg-indigo-100"
                        >
                          Feedback
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {feedbackStudentId && (
            <form onSubmit={handleSendSubmissionFeedback} className="p-5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-200 space-y-3">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">Send Feedback for Assignment</h4>
                <button type="button" onClick={() => setFeedbackStudentId('')} className="text-xs text-slate-500">Cancel</button>
              </div>
              <textarea
                rows={3}
                required
                placeholder="Write constructive feedback and recommended next steps..."
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs"
              />
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">
                Send Feedback
              </button>
            </form>
          )}
        </div>
      ) : loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-violet-600" /></div>
      ) : visibleAssignments.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
          <BookOpen className="w-12 h-12 mx-auto text-slate-300 mb-3" />
          <p className="font-bold text-sm text-slate-800 dark:text-white">No {defaultKind === 'DAILY_TASK' ? 'daily tasks' : 'assignments'} created yet</p>
          <p className="text-xs text-slate-500 mt-1">Create your first task above to assign real practice questions to your connected students.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleAssignments.map((a) => (
            <div key={a.id} className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                    {a.topic} • {a.difficulty} • {a.question_type}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    a.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-700' :
                    a.status === 'CLOSED' ? 'bg-slate-200 text-slate-700' : 'bg-amber-100 text-amber-700'
                  }`}>
                    {a.status}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{a.title}</h3>
                <p className="text-xs text-slate-500">
                  {a.question_count} questions • {a.class_name || 'Targeted Students'} • Due {new Date(a.due_date).toLocaleDateString()}
                </p>
                <div className="grid grid-cols-4 gap-2 pt-2 text-center text-xs">
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-white/5">
                    <span className="text-[10px] text-slate-400 block">Assigned</span>
                    <span className="font-bold">{a.assigned_count}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/20">
                    <span className="text-[10px] text-emerald-600 block">Done</span>
                    <span className="font-bold text-emerald-700">{a.completed_count}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/20">
                    <span className="text-[10px] text-rose-600 block">Overdue</span>
                    <span className="font-bold text-rose-700">{a.overdue_count}</span>
                  </div>
                  <div className="p-2 rounded-xl bg-violet-50 dark:bg-violet-950/20">
                    <span className="text-[10px] text-violet-600 block">Avg Acc</span>
                    <span className="font-bold text-violet-700">{a.avg_accuracy != null ? `${a.avg_accuracy}%` : '—'}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleViewDetail(a.id)}
                className="w-full py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" /> Review Submissions & Manage
              </button>
            </div>
          ))}
        </div>
      )}

      {/* CREATE ASSIGNMENT MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-2xl w-full bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-white/10 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 dark:text-white font-['Outfit']">
                Create & Assign Practice Task
              </h3>
              <button onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAssignment} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Task Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Daily DBMS Normalization Practice"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Task Type</label>
                  <select
                    value={taskKind}
                    onChange={(e) => setTaskKind(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  >
                    <option value="DAILY_TASK">Daily Task</option>
                    <option value="ASSIGNMENT">Assignment</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Describe the learning objective..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Topic / Subject *</label>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  >
                    {TOPICS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Subtopics (comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. Joins, Normalization, Indexing"
                    value={subtopicsInput}
                    onChange={(e) => setSubtopicsInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Questions</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Difficulty</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Mixed">Mixed</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Question Type</label>
                  <select
                    value={questionType}
                    onChange={(e) => setQuestionType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="CODING">Coding</option>
                    <option value="CONCEPTUAL">Conceptual / Interview</option>
                    <option value="MIXED">Mixed</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Start Date</label>
                  <input
                    type="datetime-local"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Due Date</label>
                  <input
                    type="datetime-local"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Instructions</label>
                  <input
                    type="text"
                    placeholder="Attempt every question carefully..."
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Reference Material (Optional)</label>
                  <input
                    type="text"
                    placeholder="URL or study notes..."
                    value={referenceMaterial}
                    onChange={(e) => setReferenceMaterial(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
                  />
                </div>
              </div>

              {/* Target Audience */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="font-bold text-slate-800 dark:text-white">Assign To:</label>
                  <div className="flex gap-2">
                    {[
                      { id: 'CLASS', label: 'Entire Class' },
                      { id: 'STUDENTS', label: 'Selected Students' },
                      { id: 'INDIVIDUAL', label: 'Individual Student' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetType(opt.id)}
                        className={`px-3 py-1 rounded-lg font-bold ${
                          targetType === opt.id ? 'bg-violet-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {targetType === 'CLASS' ? (
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900"
                  >
                    {classes.length === 0 && <option value="">No classes available</option>}
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.student_count || 0} approved students)</option>
                    ))}
                  </select>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1.5">
                    {students.length === 0 ? (
                      <p className="text-slate-500">No connected students yet.</p>
                    ) : (
                      students.map((s) => (
                        <label key={s.user_id} className="flex items-center gap-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 cursor-pointer">
                          <input
                            type={targetType === 'INDIVIDUAL' ? 'radio' : 'checkbox'}
                            name="assignTargetStudent"
                            checked={selectedStudentIds.includes(s.user_id)}
                            onChange={() => {
                              if (targetType === 'INDIVIDUAL') setSelectedStudentIds([s.user_id]);
                              else handleToggleStudent(s.user_id);
                            }}
                          />
                          <span className="font-bold text-slate-900 dark:text-white">{s.full_name}</span>
                          <span className="text-slate-400">({s.email})</span>
                        </label>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <select
                  value={publishStatus}
                  onChange={(e) => setPublishStatus(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14] font-bold"
                >
                  <option value="PUBLISHED">Publish Immediately</option>
                  <option value="DRAFT">Save as Draft</option>
                </select>

                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border font-bold">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold flex items-center gap-1.5"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {publishStatus === 'PUBLISHED' ? 'Create & Assign' : 'Save Draft'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
