import React, { useState, useEffect, useMemo } from 'react';
import {
  Target, Users, Layers, Sparkles, FileDown, Loader2, Search,
  ArrowLeft, CheckCircle2, AlertTriangle, Clock, Briefcase,
  Plus, Settings2, RefreshCw, BookOpen, XCircle
} from 'lucide-react';
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import apiClient from '../../services/apiClient';

const CLASS_BADGE = {
  PLACEMENT_READY: { label: 'Placement Ready', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-700/40' },
  NEARLY_READY: { label: 'Nearly Ready', cls: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-700/40' },
  NEEDS_IMPROVEMENT: { label: 'Needs Improvement', cls: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-700/40' },
  ASSESSMENT_PENDING: { label: 'Assessment Pending', cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/10' }
};

export default function PlacementReadinessTab({ departments = [], batches = [], faculty = [] }) {
  const [subTab, setSubTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [filterDept, setFilterDept] = useState('ALL');
  const [filterBatch, setFilterBatch] = useState('ALL');
  const [filterYear, setFilterYear] = useState('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  // Data
  const [overview, setOverview] = useState(null);
  const [roles, setRoles] = useState([]);
  const [programs, setPrograms] = useState([]);

  // Individual Student Profile
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [studentDetail, setStudentDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedTargetRole, setSelectedTargetRole] = useState('');
  const [generatingPlan, setGeneratingPlan] = useState(false);

  // Training Program Modal
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [progTitle, setProgTitle] = useState('');
  const [progTopics, setProgTopics] = useState('');
  const [progDept, setProgDept] = useState('');
  const [progBatch, setProgBatch] = useState('');
  const [progTrainer, setProgTrainer] = useState('');
  const [progObjectives, setProgObjectives] = useState('');
  const [progStart, setProgStart] = useState('');
  const [progEnd, setProgEnd] = useState('');

  const loadOverview = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (filterDept !== 'ALL') params.set('departmentId', filterDept);
      if (filterBatch !== 'ALL') params.set('batchId', filterBatch);
      if (filterYear !== 'ALL') params.set('academicYear', filterYear);

      const [ov, rl, tp] = await Promise.all([
        apiClient.get(`/placement-readiness/admin/overview?${params.toString()}`),
        apiClient.get('/placement-readiness/roles').catch(() => ({ roles: [] })),
        apiClient.get('/placement-readiness/training-programs').catch(() => ({ programs: [] }))
      ]);
      setOverview(ov);
      setRoles(rl.roles || []);
      setPrograms(tp.programs || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [filterDept, filterBatch, filterYear]);

  const openStudentProfile = async (studentId, roleOverride = '') => {
    setSelectedStudentId(studentId);
    setSubTab('students');
    try {
      setDetailLoading(true);
      setError('');
      const q = roleOverride ? `?targetRole=${encodeURIComponent(roleOverride)}` : '';
      const data = await apiClient.get(`/placement-readiness/students/${studentId}${q}`);
      setStudentDetail(data);
      setSelectedTargetRole(roleOverride || data?.student?.targetRole || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleGeneratePlan = async () => {
    if (!selectedStudentId) return;
    try {
      setGeneratingPlan(true);
      setError('');
      const res = await apiClient.post(`/placement-readiness/students/${selectedStudentId}/generate-plan`, {
        targetRole: selectedTargetRole || null
      });
      if (!res.hasData) {
        setError(res.message);
      } else {
        setSuccess('Draft improvement plan created. Review and approve before assigning to the student.');
        await openStudentProfile(selectedStudentId, selectedTargetRole);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleCreateProgram = async (e) => {
    e.preventDefault();
    if (!progTitle.trim()) return;
    try {
      await apiClient.post('/placement-readiness/training-programs', {
        title: progTitle.trim(),
        targetTopics: progTopics.split(',').map((s) => s.trim()).filter(Boolean),
        departmentId: progDept || null,
        batchId: progBatch || null,
        trainerUserId: progTrainer || null,
        learningObjectives: progObjectives,
        startDate: progStart || null,
        endDate: progEnd || null
      });
      setShowProgramModal(false);
      setProgTitle('');
      setProgTopics('');
      setProgObjectives('');
      setSuccess('Training program created successfully!');
      await loadOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const exportCsv = (type = 'students') => {
    if (!overview) return;
    const stamp = new Date().toISOString().slice(0, 10);
    let headers = [];
    let rows = [];
    let filename = `placement-readiness-${type}-${stamp}.csv`;

    if (type === 'departments') {
      headers = ['Department', 'Total Students', 'Assessed', 'Placement Ready', 'Nearly Ready', 'Needs Improvement', 'Assessment Pending', 'Avg Interview (%)', 'Avg Coding (%)', 'Avg Aptitude (%)'];
      rows = (overview.departmentComparison || []).map((d) => [
        `"${d.department}"`, d.totalStudents, d.assessed, d.placementReady, d.nearlyReady,
        d.needsImprovement, d.assessmentPending, d.avgInterviewScore ?? 'N/A',
        d.avgCodingScore ?? 'N/A', d.avgAptitudeScore ?? 'N/A'
      ]);
    } else if (type === 'skill-gaps') {
      headers = ['Skill / Topic', 'Students With Gap'];
      rows = (overview.topRecurringSkillGaps || []).map((g) => [`"${g.skill}"`, g.studentCount]);
    } else {
      headers = ['Student Name', 'Roll Number', 'Email', 'Department', 'Batch', 'Target Role', 'Classification', 'Overall Score (%)', 'Coverage (%)', 'Interview (%)', 'Coding (%)', 'Aptitude (%)', 'Communication (%)', 'Weak Skills Count'];
      rows = (overview.students || []).map((s) => [
        `"${(s.name || '').replace(/"/g, '""')}"`, `"${s.rollNumber || ''}"`, `"${s.email || ''}"`,
        `"${s.departmentName || ''}"`, `"${s.batchName || ''}"`, `"${s.targetRole || ''}"`,
        s.classification, s.overallScore ?? 'Pending', s.coveragePercent,
        s.interviewScore ?? 'N/A', s.codingScore ?? 'N/A', s.aptitudeScore ?? 'N/A',
        s.communicationScore ?? 'N/A', s.weakSkillsCount
      ]);
    }

    const meta = `# Generated: ${new Date().toISOString()} | Filters: dept=${filterDept}, batch=${filterBatch}, year=${filterYear}\n`;
    const csv = meta + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const academicYears = useMemo(
    () => [...new Set(batches.map((b) => b.academic_year).filter(Boolean))],
    [batches]
  );

  const filteredStudents = useMemo(() => {
    return (overview?.students || []).filter((s) => {
      const mClass = classFilter === 'ALL' || s.classification === classFilter;
      const mSearch = !studentSearch ||
        s.name?.toLowerCase().includes(studentSearch.toLowerCase()) ||
        s.email?.toLowerCase().includes(studentSearch.toLowerCase()) ||
        s.rollNumber?.toLowerCase().includes(studentSearch.toLowerCase());
      return mClass && mSearch;
    });
  }, [overview?.students, classFilter, studentSearch]);

  const metrics = overview?.metrics || {};
  const dimAvgs = overview?.dimensionAverages || {};

  const subTabs = [
    { id: 'overview', label: 'Readiness Overview', icon: Target },
    { id: 'students', label: 'Student Readiness', icon: Users },
    { id: 'skill-gaps', label: 'Skill Gap Analysis', icon: AlertTriangle },
    { id: 'departments', label: 'Department Analysis', icon: Layers },
    { id: 'training', label: 'Training Recommendations', icon: Sparkles },
    { id: 'reports', label: 'Readiness Reports', icon: FileDown }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit']">
            Placement Readiness & Skill Gap Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Evidence-based readiness analysis strictly separating Skill Readiness, AI Recommendations, and Company Eligibility.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="ALL">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select
            value={filterBatch}
            onChange={(e) => setFilterBatch(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-semibold"
          >
            <option value="ALL">All Batches</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {academicYears.length > 0 && (
            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-semibold"
            >
              <option value="ALL">All Years</option>
              {academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <button
            onClick={loadOverview}
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Internal Section Tabs */}
      <div className="flex border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 rounded-2xl p-1 gap-1 overflow-x-auto no-scrollbar">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => { setSubTab(t.id); if (t.id !== 'students') setSelectedStudentId(null); }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {success}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <XCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {loading && !overview ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-indigo-600" /></div>
      ) : (
        <>
          {/* 1. READINESS OVERVIEW */}
          {subTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                  <p className="text-[11px] font-bold text-slate-500 uppercase">Total Students</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{metrics.totalStudents ?? 0}</p>
                  <p className="text-[11px] text-slate-500">{metrics.assessedStudents ?? 0} assessed</p>
                </div>
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-700/40">
                  <p className="text-[11px] font-bold text-emerald-700 uppercase">Placement Ready</p>
                  <p className="text-2xl font-black text-emerald-800 dark:text-emerald-300 mt-1">{metrics.placementReadyCount ?? 0}</p>
                  <p className="text-[11px] text-emerald-700/80">{metrics.nearlyReadyCount ?? 0} nearly ready</p>
                </div>
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-700/40">
                  <p className="text-[11px] font-bold text-amber-700 uppercase">Needs Improvement</p>
                  <p className="text-2xl font-black text-amber-800 dark:text-amber-300 mt-1">{metrics.needsImprovementCount ?? 0}</p>
                  <p className="text-[11px] text-amber-700/80">{metrics.inTrainingCount ?? 0} in training</p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                  <p className="text-[11px] font-bold text-slate-600 uppercase">Assessment Pending</p>
                  <p className="text-2xl font-black text-slate-800 dark:text-white mt-1">{metrics.assessmentPendingCount ?? 0}</p>
                  <p className="text-[11px] text-slate-500">{metrics.eligibleForActiveDrivesCount ?? 0} eligible for active drives</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-3">Placement Readiness Distribution</h3>
                  {metrics.totalStudents > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={(overview?.distribution || []).filter((d) => d.value > 0)}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={3}
                          >
                            {(overview?.distribution || []).filter((d) => d.value > 0).map((entry, idx) => (
                              <Cell key={idx} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="py-16 text-center text-xs text-slate-400">No students enrolled yet.</p>
                  )}
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-3">Skill Dimension Averages (Assessed Students Only)</h3>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={[
                        { dimension: 'Interview', score: dimAvgs.interview ?? 0 },
                        { dimension: 'Coding', score: dimAvgs.coding ?? 0 },
                        { dimension: 'Aptitude', score: dimAvgs.aptitude ?? 0 },
                        { dimension: 'Communication', score: dimAvgs.communication ?? 0 }
                      ]}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis dataKey="dimension" fontSize={11} />
                        <YAxis domain={[0, 100]} fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="score" name="Average (%)" fill="#5145E5" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">Top Recurring Skill Gaps</h3>
                  {(overview?.topRecurringSkillGaps || []).length > 0 ? (
                    <div className="space-y-2">
                      {overview.topRecurringSkillGaps.slice(0, 6).map((g) => (
                        <div key={g.skill} className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">{g.skill}</span>
                          <span className="font-bold text-amber-700">{g.studentCount} student{g.studentCount > 1 ? 's' : ''}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 py-8 text-center">Insufficient assessment data to rank skill gaps yet.</p>
                  )}
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">Scoring Methodology (Transparent)</h3>
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
                    <p>Weights: Interview <strong>{overview?.config?.weight_interview}%</strong>, Coding <strong>{overview?.config?.weight_coding}%</strong>, Aptitude <strong>{overview?.config?.weight_aptitude}%</strong>, Communication <strong>{overview?.config?.weight_communication}%</strong>.</p>
                    <p>Thresholds: <span className="text-emerald-700 font-bold">Ready ≥ {overview?.config?.threshold_ready}%</span> • <span className="text-blue-700 font-bold">Nearly Ready ≥ {overview?.config?.threshold_nearly_ready}%</span> • <span className="text-amber-700 font-bold">Needs Improvement &lt; {overview?.config?.threshold_nearly_ready}%</span>.</p>
                    <p>Students with fewer than <strong>{overview?.config?.min_dimensions_required}</strong> assessed dimensions are strictly classified as <strong>Assessment Pending</strong> — never penalized as weak.</p>
                    <p className="text-slate-500">Note: Official company eligibility is evaluated separately in Active Placement Drives.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. STUDENT READINESS & INDIVIDUAL PROFILE */}
          {subTab === 'students' && !selectedStudentId && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search student, email, or roll no..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    className="pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs w-64"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="ALL">All Classifications</option>
                  <option value="PLACEMENT_READY">Placement Ready</option>
                  <option value="NEARLY_READY">Nearly Ready</option>
                  <option value="NEEDS_IMPROVEMENT">Needs Improvement</option>
                  <option value="ASSESSMENT_PENDING">Assessment Pending</option>
                </select>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                    <tr>
                      <th className="p-3.5">Student</th>
                      <th className="p-3.5">Dept / Batch</th>
                      <th className="p-3.5">Readiness Status</th>
                      <th className="p-3.5 text-center">Score</th>
                      <th className="p-3.5 text-center">Coverage</th>
                      <th className="p-3.5 text-center">Interview</th>
                      <th className="p-3.5 text-center">Coding</th>
                      <th className="p-3.5 text-center">Aptitude</th>
                      <th className="p-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {filteredStudents.map((s) => {
                      const badge = CLASS_BADGE[s.classification] || CLASS_BADGE.ASSESSMENT_PENDING;
                      return (
                        <tr key={s.studentId} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                          <td className="p-3.5">
                            <p className="font-bold text-slate-900 dark:text-white">{s.name}</p>
                            <p className="text-[11px] text-slate-500">{s.rollNumber ? `${s.rollNumber} • ` : ''}{s.email}</p>
                          </td>
                          <td className="p-3.5">{s.departmentName} • {s.batchName}</td>
                          <td className="p-3.5">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.cls}`}>{badge.label}</span>
                          </td>
                          <td className="p-3.5 text-center font-bold">{s.overallScore != null ? `${s.overallScore}%` : 'Pending'}</td>
                          <td className="p-3.5 text-center">{s.coveragePercent}%</td>
                          <td className="p-3.5 text-center">{s.interviewScore != null ? `${s.interviewScore}%` : '—'}</td>
                          <td className="p-3.5 text-center">{s.codingScore != null ? `${s.codingScore}%` : '—'}</td>
                          <td className="p-3.5 text-center">{s.aptitudeScore != null ? `${s.aptitudeScore}%` : '—'}</td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => openStudentProfile(s.studentId)}
                              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold"
                            >
                              View Profile
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredStudents.length === 0 && (
                      <tr><td colSpan="9" className="p-10 text-center text-slate-400">No students match your filters.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* INDIVIDUAL STUDENT READINESS PROFILE */}
          {subTab === 'students' && selectedStudentId && (
            <div className="space-y-5">
              <button onClick={() => setSelectedStudentId(null)} className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Back to Student Readiness List
              </button>

              {detailLoading || !studentDetail ? (
                <div className="py-12 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>
              ) : (
                <div className="space-y-5">
                  <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-start justify-between flex-wrap gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-xl font-black text-slate-900 dark:text-white">{studentDetail.student.name}</h3>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${(CLASS_BADGE[studentDetail.readiness.classification] || CLASS_BADGE.ASSESSMENT_PENDING).cls}`}>
                          {(CLASS_BADGE[studentDetail.readiness.classification] || CLASS_BADGE.ASSESSMENT_PENDING).label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {studentDetail.student.rollNumber ? `${studentDetail.student.rollNumber} • ` : ''}
                        {studentDetail.student.email} • {studentDetail.student.departmentName} • {studentDetail.student.batchName}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{studentDetail.readiness.explanation}</p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={selectedTargetRole}
                        onChange={(e) => openStudentProfile(selectedStudentId, e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs font-semibold"
                      >
                        <option value="">General Readiness</option>
                        {roles.map((r) => <option key={r.id} value={r.role_name}>{r.role_name}</option>)}
                      </select>
                      <button
                        onClick={handleGeneratePlan}
                        disabled={generatingPlan}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        {generatingPlan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        Generate Draft Plan
                      </button>
                    </div>
                  </div>

                  {/* Evidence Breakdown Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-1.5">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">Interview Performance</h4>
                      <p>Completed: <strong>{studentDetail.evidence.interviews.completedCount}</strong></p>
                      <p>Overall Avg: <strong>{studentDetail.evidence.interviews.avgScore != null ? `${studentDetail.evidence.interviews.avgScore}%` : 'Not Yet Assessed'}</strong></p>
                      <p>Communication: <strong>{studentDetail.evidence.interviews.communicationAvg != null ? `${studentDetail.evidence.interviews.communicationAvg}%` : 'Not Yet Assessed'}</strong></p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-1.5">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">Coding Skills</h4>
                      <p>Attempted / Solved: <strong>{studentDetail.evidence.coding.attempted} / {studentDetail.evidence.coding.solved}</strong></p>
                      <p>Success Rate: <strong>{studentDetail.evidence.coding.successRate != null ? `${studentDetail.evidence.coding.successRate}%` : 'Not Yet Assessed'}</strong></p>
                      <p>Languages: <strong>{studentDetail.evidence.coding.languages.join(', ') || 'No Records'}</strong></p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-1.5">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">Aptitude & Core CS</h4>
                      <p>Questions Attempted: <strong>{studentDetail.evidence.aptitude.attempted}</strong></p>
                      <p>Correct: <strong>{studentDetail.evidence.aptitude.correct}</strong></p>
                      <p>Accuracy: <strong>{studentDetail.evidence.aptitude.avgScore != null ? `${studentDetail.evidence.aptitude.avgScore}%` : 'Not Yet Assessed'}</strong></p>
                    </div>
                  </div>

                  {/* Role-Based Skill Gap Table */}
                  {studentDetail.skillGap?.comparison?.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto">
                      <div className="p-4 border-b border-slate-200 dark:border-white/10 font-bold text-sm">
                        Role-Based Skill Gap Analysis: {studentDetail.skillGap.targetRole}
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                          <tr>
                            <th className="p-3">Required Skill</th>
                            <th className="p-3 text-center">Required</th>
                            <th className="p-3 text-center">Current</th>
                            <th className="p-3 text-center">Gap</th>
                            <th className="p-3">Status</th>
                            <th className="p-3">Evidence Source</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                          {studentDetail.skillGap.comparison.map((c) => (
                            <tr key={c.skill}>
                              <td className="p-3 font-bold">{c.skill}</td>
                              <td className="p-3 text-center">{c.requiredScore}%</td>
                              <td className="p-3 text-center">{c.currentScore != null ? `${c.currentScore}%` : '—'}</td>
                              <td className="p-3 text-center">{c.gap != null ? `${c.gap}%` : 'Pending'}</td>
                              <td className="p-3 font-bold">{c.status.replace('_', ' ')}</td>
                              <td className="p-3 text-slate-500">{c.source}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Draft / Approved Improvement Plans */}
                  <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3 text-xs">
                    <h4 className="font-bold text-sm">AI Improvement Plans (Requires Approval Before Official Assignment)</h4>
                    {(studentDetail.improvementPlans || []).length === 0 ? (
                      <p className="text-slate-400">No improvement plans generated yet. Click "Generate Draft Plan" above.</p>
                    ) : (
                      studentDetail.improvementPlans.map((p) => (
                        <div key={p.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-1.5">
                          <div className="flex justify-between font-bold">
                            <span>{p.title}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] bg-indigo-100 text-indigo-700">{p.status}</span>
                          </div>
                          {(p.steps || []).map((st, idx) => (
                            <p key={idx} className="text-slate-600 dark:text-slate-300">
                              • <strong>{st.week || `Step ${st.order}`}:</strong> {st.topic} ({st.practiceCount} qs, {st.difficulty}) — {st.reason}
                            </p>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. SKILL GAP ANALYSIS */}
          {subTab === 'skill-gaps' && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10">
                <h3 className="font-bold text-base mb-1">Top Recurring Skill Gaps Across College</h3>
                <p className="text-xs text-slate-500 mb-4">Click any student in Student Readiness to run role-specific gap analysis.</p>
                {(overview?.topRecurringSkillGaps || []).length > 0 ? (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.topRecurringSkillGaps} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                        <XAxis type="number" fontSize={11} />
                        <YAxis dataKey="skill" type="category" width={150} fontSize={11} />
                        <Tooltip />
                        <Bar dataKey="studentCount" name="Students With Gap" fill="#f59e0b" radius={[0, 6, 6, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-12 text-center text-xs text-slate-400">No recurring skill gaps recorded yet — students need completed assessments.</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {roles.map((r) => (
                  <div key={r.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">{r.role_name}</h4>
                    <p className="text-[11px] text-slate-500 uppercase">{r.domain}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(r.required_skills || []).map((sk) => (
                        <span key={sk.skill} className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 font-semibold text-[10px]">
                          {sk.skill} (≥{sk.minScore}%)
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. DEPARTMENT ANALYSIS */}
          {subTab === 'departments' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-white/5 text-slate-500">
                    <tr>
                      <th className="p-3.5">Department</th>
                      <th className="p-3.5 text-center">Total</th>
                      <th className="p-3.5 text-center">Assessed</th>
                      <th className="p-3.5 text-center">Ready</th>
                      <th className="p-3.5 text-center">Needs Imp.</th>
                      <th className="p-3.5 text-center">Pending</th>
                      <th className="p-3.5 text-center">Interview Avg</th>
                      <th className="p-3.5 text-center">Coding Avg</th>
                      <th className="p-3.5 text-center">Aptitude Avg</th>
                      <th className="p-3.5">Top Weak Topics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {(overview?.departmentComparison || []).map((d) => (
                      <tr key={d.department}>
                        <td className="p-3.5 font-bold">{d.department}</td>
                        <td className="p-3.5 text-center">{d.totalStudents}</td>
                        <td className="p-3.5 text-center">{d.assessed}</td>
                        <td className="p-3.5 text-center text-emerald-600 font-bold">{d.placementReady}</td>
                        <td className="p-3.5 text-center text-amber-600 font-bold">{d.needsImprovement}</td>
                        <td className="p-3.5 text-center text-slate-500">{d.assessmentPending}</td>
                        <td className="p-3.5 text-center">{d.avgInterviewScore != null ? `${d.avgInterviewScore}%` : '—'}</td>
                        <td className="p-3.5 text-center">{d.avgCodingScore != null ? `${d.avgCodingScore}%` : '—'}</td>
                        <td className="p-3.5 text-center">{d.avgAptitudeScore != null ? `${d.avgAptitudeScore}%` : '—'}</td>
                        <td className="p-3.5 text-slate-500">{d.topWeakTopics.map((w) => `${w.topic} (${w.count})`).join(', ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. TRAINING RECOMMENDATIONS & PLACEMENT DRIVES */}
          {subTab === 'training' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h3 className="font-bold text-base">Skill-Gap Training Programs</h3>
                  <p className="text-xs text-slate-500">Organize targeted training batches based on real recurring weak topics.</p>
                </div>
                <button
                  onClick={() => setShowProgramModal(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Create Training Program
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {programs.map((p) => (
                  <div key={p.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                    <div className="flex justify-between items-start">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">{p.title}</h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">{p.status}</span>
                    </div>
                    <p className="text-slate-500">{p.department_name || 'All Departments'} • {p.batch_name || 'All Batches'} • Trainer: {p.trainer_name || 'Unassigned'}</p>
                    <p>Topics: <strong>{(p.target_topics || []).join(', ') || 'General'}</strong></p>
                    <p>Participants: <strong>{p.participant_count}</strong> ({p.completed_count} completed)</p>
                  </div>
                ))}
                {programs.length === 0 && (
                  <div className="col-span-full p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-400">
                    No training programs created yet.
                  </div>
                )}
              </div>

              {/* Active Placement Drives Eligibility vs Readiness */}
              <div className="space-y-3">
                <h3 className="font-bold text-base">Active Placement Drive Readiness (Eligibility ≠ Readiness)</h3>
                {(overview?.drives || []).length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border text-xs text-slate-400">
                    No active placement drives open right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {overview.drives.map((d) => (
                      <div key={d.jobId} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white">{d.title} — {d.companyName}</h4>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 font-bold">{d.eligibleCount} Eligible</div>
                          <div className="p-2 rounded-xl bg-rose-50 text-rose-700 font-bold">{d.notEligibleCount} Not Eligible</div>
                          <div className="p-2 rounded-xl bg-slate-100 text-slate-600 font-bold">{d.pendingAssessmentCount} Pending</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. READINESS REPORTS & EXPORTS */}
          {subTab === 'reports' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { key: 'students', title: 'Student Readiness Report', desc: 'Individual classifications, scores, coverage, and weak skill counts.' },
                { key: 'departments', title: 'Department Readiness Report', desc: 'Department-wise averages, assessed students, and readiness breakdown.' },
                { key: 'skill-gaps', title: 'Skill Gap Summary Report', desc: 'Top recurring weak topics across the filtered college scope.' }
              ].map((rep) => (
                <div key={rep.key} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 space-y-3 flex flex-col justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">{rep.title}</h4>
                    <p className="text-xs text-slate-500 mt-1">{rep.desc}</p>
                    <p className="text-[10px] text-slate-400 mt-2">Includes generation timestamp & active filters.</p>
                  </div>
                  <button
                    onClick={() => exportCsv(rep.key)}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <FileDown className="w-4 h-4" /> Export CSV
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* CREATE TRAINING PROGRAM MODAL */}
      {showProgramModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-white/10 shadow-2xl space-y-4 text-xs">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Create Training Program</h3>
            <form onSubmit={handleCreateProgram} className="space-y-3">
              <input required placeholder="Program Title (e.g. CSE DSA Bootcamp)" value={progTitle} onChange={(e) => setProgTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]" />
              <input placeholder="Target Topics (comma-separated, e.g. DSA, DBMS)" value={progTopics} onChange={(e) => setProgTopics(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]" />
              <select value={progDept} onChange={(e) => setProgDept(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]">
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select value={progBatch} onChange={(e) => setProgBatch(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]">
                <option value="">All Batches</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select value={progTrainer} onChange={(e) => setProgTrainer(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]">
                <option value="">Assign Trainer (Optional)</option>
                {faculty.map((f) => <option key={f.user_id || f.id} value={f.user_id || f.id}>{f.full_name}</option>)}
              </select>
              <textarea rows={2} placeholder="Learning Objectives" value={progObjectives} onChange={(e) => setProgObjectives(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={progStart} onChange={(e) => setProgStart(e.target.value)} className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]" />
                <input type="date" value={progEnd} onChange={(e) => setProgEnd(e.target.value)} className="px-3 py-2 rounded-xl border bg-slate-50 dark:bg-[#080c14]" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowProgramModal(false)} className="px-4 py-2 rounded-xl border font-bold">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
