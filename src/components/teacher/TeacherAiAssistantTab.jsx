import React, { useState } from 'react';
import { Bot, Sparkles, Send, Loader2, PlusCircle } from 'lucide-react';
import apiClient from '../../services/apiClient';

export default function TeacherAiAssistantTab({ students = [], onCreateFromDraft }) {
  const [selectedStudentId, setSelectedStudentId] = useState(students[0]?.user_id || '');
  const [action, setAction] = useState('SUMMARY');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleRun = async (e) => {
    e?.preventDefault();
    try {
      setLoading(true);
      setError('');
      const res = await apiClient.post('/mentorship/ai/teacher-assistant', {
        studentId: selectedStudentId || null,
        action,
        prompt
      });
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] flex items-center gap-2">
          <Bot className="w-7 h-7 text-violet-600" /> AI Teaching Assistant
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Analyze real student attempts, generate weekly progress summaries, and draft targeted practice assignments for your review.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <form onSubmit={handleRun} className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Select Connected Student</label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            >
              <option value="">General Teaching Guidance</option>
              {students.map((s) => (
                <option key={s.user_id} value={s.user_id}>{s.full_name} ({s.email})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Assistant Action</label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14]"
            >
              <option value="SUMMARY">Summarize Student Performance</option>
              <option value="WEAK_TOPICS">Identify Weak Topics & Mistakes</option>
              <option value="WEEKLY_REPORT">Prepare Weekly Progress Summary</option>
              <option value="GENERATE_ASSIGNMENT">Suggest & Draft Practice Assignment</option>
              <option value="LEARNING_PLAN">Suggest Personalized Learning Plan</option>
            </select>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Optional instruction (e.g. Focus on DBMS and SQL Joins weakness)..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080c14] text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Generate
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-4">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-sm">
            <h3 className="font-bold text-sm text-violet-600 uppercase tracking-wider mb-3">AI Assistant Analysis</h3>
            <div className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {result.reply}
            </div>
          </div>

          {result.draftAssignment && (
            <div className="p-6 rounded-3xl bg-violet-50/70 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/40 flex items-center justify-between flex-wrap gap-4">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase text-violet-600">Draft Assignment Ready for Teacher Review</span>
                <h4 className="font-bold text-base text-slate-900 dark:text-white">{result.draftAssignment.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {result.draftAssignment.topic} • {result.draftAssignment.questionCount} {result.draftAssignment.questionType} questions ({result.draftAssignment.difficulty})
                </p>
              </div>
              {onCreateFromDraft && (
                <button
                  onClick={() => onCreateFromDraft({ ...result.draftAssignment, studentId: selectedStudentId || null })}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" /> Review & Assign Task
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
