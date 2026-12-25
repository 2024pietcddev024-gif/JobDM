import React, { useState, useEffect } from 'react';
import {
  X, CheckCircle2, XCircle, AlertCircle, Clock, ArrowRight,
  ArrowLeft, Loader2, BookOpen, Send, Code2, Sparkles
} from 'lucide-react';
import apiClient from '../../services/apiClient';

export default function TaskPracticeModal({ assignmentId, onClose, onCompleted }) {
  const [loading, setLoading] = useState(true);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [error, setError] = useState('');
  const [assignment, setAssignment] = useState(null);
  const [assignmentStudent, setAssignmentStudent] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [attemptsByQ, setAttemptsByQ] = useState({});
  const [currentIdx, setCurrentIdx] = useState(0);

  // Active answer inputs
  const [selectedOption, setSelectedOption] = useState('');
  const [textAnswer, setTextAnswer] = useState('');
  const [codeAnswer, setCodeAnswer] = useState('');
  const [codeLang, setCodeLang] = useState('python');
  const [codingPassed, setCodingPassed] = useState(null);
  const [qStartTime, setQStartTime] = useState(Date.now());

  const loadTask = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await apiClient.get(`/mentorship/assignments/${assignmentId}`);
      setAssignment(data.assignment);
      setAssignmentStudent(data.assignmentStudent);
      setQuestions(data.questions || []);

      const map = {};
      for (const att of (data.attempts || [])) {
        map[att.assignment_question_id] = att;
      }
      setAttemptsByQ(map);

      // Jump to first unattempted question for seamless resume
      const firstUnattempted = (data.questions || []).findIndex((q) => !map[q.id]);
      const startIndex = firstUnattempted >= 0 ? firstUnattempted : 0;
      setCurrentIdx(startIndex);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (assignmentId) loadTask();
  }, [assignmentId]);

  const currentQ = questions[currentIdx];

  useEffect(() => {
    if (!currentQ) return;
    setQStartTime(Date.now());
    const prev = attemptsByQ[currentQ.id];
    setSelectedOption(prev?.submitted_answer || '');
    setTextAnswer(prev?.submitted_answer || '');
    const starter = currentQ.starter_code && typeof currentQ.starter_code === 'object'
      ? (currentQ.starter_code[codeLang] || currentQ.starter_code.python || Object.values(currentQ.starter_code)[0] || '')
      : (currentQ.starter_code || '');
    setCodeAnswer(prev?.submitted_code || starter);
    setCodingPassed(null);
  }, [currentIdx, currentQ?.id]);

  const handleRecordAttempt = async () => {
    if (!currentQ) return;
    const elapsed = Math.max(1, Math.round((Date.now() - qStartTime) / 1000));
    const payload = {
      questionId: currentQ.id,
      timeSpentSeconds: elapsed
    };

    if (currentQ.question_type === 'MCQ') {
      if (!selectedOption) {
        setError('Please select an option before saving your answer.');
        return;
      }
      payload.submittedAnswer = selectedOption;
    } else if (currentQ.question_type === 'CODING') {
      if (!codeAnswer.trim()) {
        setError('Please write your code solution before recording your attempt.');
        return;
      }
      payload.submittedCode = codeAnswer;
      payload.language = codeLang;
      payload.codingPassed = codingPassed;
    } else {
      if (!textAnswer.trim()) {
        setError('Please enter your answer before recording your attempt.');
        return;
      }
      payload.submittedAnswer = textAnswer;
    }

    try {
      setSubmittingAnswer(true);
      setError('');
      const res = await apiClient.post(`/mentorship/assignments/${assignmentId}/questions/attempt`, payload);
      setAttemptsByQ((prev) => ({ ...prev, [currentQ.id]: res.attempt }));
      setAssignmentStudent(res.assignmentStudent);
      if (onCompleted) onCompleted(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleSubmitTask = async () => {
    try {
      setSubmittingTask(true);
      setError('');
      const res = await apiClient.post(`/mentorship/assignments/${assignmentId}/submit`, {});
      setAssignmentStudent(res.assignmentStudent);
      await loadTask();
      if (onCompleted) onCompleted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingTask(false);
    }
  };

  const attemptedCount = Object.keys(attemptsByQ).length;
  const totalCount = questions.length;
  const isCompleted = assignmentStudent?.status === 'COMPLETED';
  const allAttempted = totalCount > 0 && attemptedCount >= totalCount;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="max-w-4xl w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-4 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/30 dark:to-purple-950/20">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {assignment?.topic || 'Practice Task'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300">
                {assignment?.difficulty || 'Medium'}
              </span>
              {isCompleted && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  Completed • {Math.round(assignmentStudent.accuracy_percent)}% Accuracy
                </span>
              )}
            </div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white mt-1.5 font-['Outfit']">
              {assignment?.title || 'Loading Task...'}
            </h2>
            {assignment?.instructions && (
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{assignment.instructions}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/80 dark:hover:bg-white/10 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <p className="text-xs font-semibold text-slate-500">Loading task questions...</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/40 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}

            {assignment?.reference_material && (
              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/40 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2">
                <BookOpen className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                <div>
                  <span className="font-bold">Reference Material:</span> {assignment.reference_material}
                </div>
              </div>
            )}

            {/* Question Stepper Pills */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {questions.map((q, idx) => {
                  const att = attemptsByQ[q.id];
                  const isCurrent = idx === currentIdx;
                  let pillCls = 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400';
                  if (att) {
                    pillCls = att.evaluation_status === 'CORRECT'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                      : att.evaluation_status === 'PARTIAL'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300';
                  }
                  return (
                    <button
                      key={q.id}
                      onClick={() => setCurrentIdx(idx)}
                      className={`w-8 h-8 rounded-lg text-xs font-bold transition-all ${pillCls} ${
                        isCurrent ? 'ring-2 ring-indigo-600 scale-105' : ''
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Attempted: {attemptedCount} / {totalCount}
              </span>
            </div>

            {/* Active Question Card */}
            {currentQ && (
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    Question {currentIdx + 1} of {totalCount} • {currentQ.question_type}
                  </span>
                  <span>{currentQ.subtopic || currentQ.topic} ({currentQ.difficulty})</span>
                </div>

                <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white whitespace-pre-wrap leading-relaxed">
                  {currentQ.question_text}
                </p>

                {/* MCQ Options */}
                {currentQ.question_type === 'MCQ' && Array.isArray(currentQ.options) && (
                  <div className="space-y-2.5">
                    {currentQ.options.map((opt, idx) => {
                      const active = selectedOption === opt;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isCompleted}
                          onClick={() => setSelectedOption(opt)}
                          className={`w-full p-3.5 rounded-xl border text-left text-sm transition-all flex items-center gap-3 ${
                            active
                              ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-500 text-indigo-900 dark:text-white font-semibold'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-white/10 hover:border-indigo-300 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className={`w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 ${
                            active ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 text-slate-500'
                          }`}>
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Conceptual Answer */}
                {currentQ.question_type === 'CONCEPTUAL' && (
                  <textarea
                    rows={5}
                    disabled={isCompleted}
                    value={textAnswer}
                    onChange={(e) => setTextAnswer(e.target.value)}
                    placeholder="Write a clear, detailed technical explanation..."
                    className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                )}

                {/* Coding Answer */}
                {currentQ.question_type === 'CODING' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Code2 className="w-4 h-4 text-indigo-500" />
                        <select
                          value={codeLang}
                          disabled={isCompleted}
                          onChange={(e) => setCodeLang(e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-semibold"
                        >
                          <option value="python">Python</option>
                          <option value="javascript">JavaScript</option>
                          <option value="cpp">C++</option>
                          <option value="java">Java</option>
                        </select>
                      </div>
                      {!isCompleted && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <span>Self-test status:</span>
                          <select
                            value={codingPassed === null ? '' : String(codingPassed)}
                            onChange={(e) => setCodingPassed(e.target.value === 'true' ? true : e.target.value === 'PARTIAL' ? 'PARTIAL' : null)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs"
                          >
                            <option value="">In Progress</option>
                            <option value="PARTIAL">Partial Tests Passed</option>
                            <option value="true">All Tests Passed</option>
                          </select>
                        </label>
                      )}
                    </div>
                    <textarea
                      rows={9}
                      disabled={isCompleted}
                      value={codeAnswer}
                      onChange={(e) => setCodeAnswer(e.target.value)}
                      placeholder="Write your solution code here..."
                      className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 text-slate-100 font-mono text-xs focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                )}

                {/* Recorded Attempt Feedback */}
                {attemptsByQ[currentQ.id] && (
                  <div className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    attemptsByQ[currentQ.id].evaluation_status === 'CORRECT'
                      ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-700/40 text-emerald-900 dark:text-emerald-200'
                      : attemptsByQ[currentQ.id].evaluation_status === 'PARTIAL'
                        ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-700/40 text-amber-900 dark:text-amber-200'
                        : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-700/40 text-rose-900 dark:text-rose-200'
                  }`}>
                    <div className="font-bold flex items-center gap-1.5">
                      {attemptsByQ[currentQ.id].evaluation_status === 'CORRECT' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600" />
                      )}
                      Recorded Status: {attemptsByQ[currentQ.id].evaluation_status} ({Math.round(attemptsByQ[currentQ.id].score_percent)}%)
                    </div>
                    {attemptsByQ[currentQ.id].ai_feedback && (
                      <p>{attemptsByQ[currentQ.id].ai_feedback}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold disabled:opacity-40 flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={currentIdx >= totalCount - 1}
              onClick={() => setCurrentIdx((i) => Math.min(totalCount - 1, i + 1))}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold disabled:opacity-40 flex items-center gap-1"
            >
              Next <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isCompleted && (
              <button
                type="button"
                disabled={submittingAnswer}
                onClick={handleRecordAttempt}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                {submittingAnswer ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Save & Check Answer
              </button>
            )}

            {!isCompleted ? (
              <button
                type="button"
                disabled={!allAttempted || submittingTask}
                onClick={handleSubmitTask}
                title={allAttempted ? 'Submit completed task' : `Attempt all ${totalCount} questions first`}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                {submittingTask ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Submit Task ({attemptedCount}/{totalCount})
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
