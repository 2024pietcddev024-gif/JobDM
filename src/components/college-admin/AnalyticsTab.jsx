import React, { useState, useEffect } from 'react';
import { 
  BarChart3, MessageSquare, BrainCircuit, Code2, 
  AlertTriangle, Star, Activity, TrendingUp, Search, 
  Eye, Zap, Loader2, ArrowUpRight, Award, ShieldAlert
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, 
  PieChart, Pie, Cell, LineChart, Line, AreaChart, Area, Legend 
} from 'recharts';
import { fetchCollegeAdminApi } from './adminApi';
import { useTheme } from '../../context/ThemeContext';

const TIER_COLORS = ['#059669', '#5145E5', '#d97706', '#dc2626'];

export default function AnalyticsTab() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Data states
  const [interviews, setInterviews] = useState([]);
  const [readiness, setReadiness] = useState(null);
  const [aptitude, setAptitude] = useState(null);
  const [coding, setCoding] = useState(null);
  const [weakSkills, setWeakSkills] = useState(null);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError('');
      const [ints, rds, apt, cod, weak] = await Promise.all([
        fetchCollegeAdminApi('/analytics/interviews').catch(() => []),
        fetchCollegeAdminApi('/analytics/readiness-trends').catch(() => null),
        fetchCollegeAdminApi('/analytics/aptitude').catch(() => null),
        fetchCollegeAdminApi('/analytics/coding').catch(() => null),
        fetchCollegeAdminApi('/analytics/weak-skills').catch(() => null)
      ]);
      setInterviews(ints || []);
      setReadiness(rds);
      setAptitude(apt);
      setCoding(cod);
      setWeakSkills(weak);
    } catch (err) {
      setError(err.message || 'Failed to load analytics dossier');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#5145E5] dark:text-indigo-400" />
        <p className="text-xs text-[#536179] dark:text-slate-400 font-semibold tracking-wider uppercase">Aggregating Institutional AI Analytics...</p>
      </div>
    );
  }

  const tiersData = [
    { name: 'Exemplary (>= 8.5)', value: readiness?.tiers?.exemplary || 0, color: '#059669' },
    { name: 'Advanced (7.0 - 8.4)', value: readiness?.tiers?.advanced || 0, color: '#5145E5' },
    { name: 'Intermediate (5.0 - 6.9)', value: readiness?.tiers?.intermediate || 0, color: '#d97706' },
    { name: 'Beginner (< 5.0)', value: readiness?.tiers?.beginner || 0, color: '#dc2626' }
  ];

  const filteredInterviews = interviews.filter(i => 
    !search || 
    (i.student_name && i.student_name.toLowerCase().includes(search.toLowerCase())) ||
    (i.student_email && i.student_email.toLowerCase().includes(search.toLowerCase())) ||
    (i.category && i.category.toLowerCase().includes(search.toLowerCase())) ||
    (i.department_name && i.department_name.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-[#5145E5] dark:text-indigo-400" /> Interview & Aptitude Analytics Dossier
        </h2>
        <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
          Formative student readiness trends, mock interview reports, aptitude quizzes, and diagnostic weak skills
        </p>
      </div>

      {/* Top 4 KPI Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#536179] dark:text-slate-400">Total Interviews</span>
            <MessageSquare className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" />
          </div>
          <p className="text-2xl font-black text-[#172033] dark:text-white">{interviews.length}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500">Candidate practice sessions</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#536179] dark:text-slate-400">Assessed Students</span>
            <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{readiness?.tiers?.total_assessed || 0}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500">Students with AI verdicts</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#536179] dark:text-slate-400">Aptitude Quizzes</span>
            <BrainCircuit className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-2xl font-black text-purple-600 dark:text-purple-400">{aptitude?.summary?.total_tests || 0}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500">Avg Score: {Math.round(aptitude?.summary?.avg_score || 0)}%</p>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#536179] dark:text-slate-400">Coding Challenges</span>
            <Code2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
          </div>
          <p className="text-2xl font-black text-cyan-600 dark:text-cyan-400">{coding?.summary?.total_solved || 0}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500">Solved out of {coding?.summary?.total_attempts || 0} attempts</p>
        </div>
      </div>

      {/* Visual Charts: Readiness Distribution & 6-Month Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Readiness Tiers Distribution */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Interview Readiness Tiers
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Distribution of students across mastery levels</p>
          </div>

          <div className="h-64 flex items-center justify-center">
            {readiness?.tiers?.total_assessed > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={tiersData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {tiersData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: isDark ? '#0f172a' : '#FFFFFF', 
                      borderColor: isDark ? '#334155' : '#DCE2EF', 
                      borderRadius: '12px', 
                      fontSize: '12px',
                      color: isDark ? '#FFFFFF' : '#172033',
                      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                    }} 
                    itemStyle={{ color: isDark ? '#E2E8F0' : '#172033' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px', color: isDark ? '#94A3B8' : '#536179' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-xs text-[#536179] dark:text-slate-500">No student assessments available yet.</div>
            )}
          </div>
        </div>

        {/* 6-Month Improvement Trends */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> 6-Month Average Score Trend
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Monthly interview performance progression</p>
          </div>

          <div className="h-64">
            {readiness?.trends?.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={readiness.trends} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#5145E5" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#5145E5" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="period" stroke={isDark ? '#64748b' : '#718096'} fontSize={11} />
                  <YAxis domain={[0, 10]} stroke={isDark ? '#64748b' : '#718096'} fontSize={11} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: isDark ? '#0f172a' : '#FFFFFF', 
                      borderColor: isDark ? '#334155' : '#DCE2EF', 
                      borderRadius: '12px', 
                      fontSize: '12px',
                      color: isDark ? '#FFFFFF' : '#172033',
                      boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                    }} 
                    itemStyle={{ color: isDark ? '#E2E8F0' : '#172033' }}
                  />
                  <Area type="monotone" dataKey="avg_score" name="Avg Score (/10)" stroke="#5145E5" strokeWidth={2} fillOpacity={1} fill="url(#scoreGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#536179] dark:text-slate-500">No trend history available.</div>
            )}
          </div>
        </div>
      </div>

      {/* Diagnostic Weak Skills & Speech Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lowest Scoring Domains */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-400" /> Focus Areas (Lowest Scoring Domains)
              </h3>
              <p className="text-xs text-[#536179] dark:text-slate-400">Interview categories needing remedial workshop attention</p>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">Target Training</span>
          </div>

          <div className="space-y-2.5">
            {weakSkills?.lowestScoringDomains?.length > 0 ? (
              weakSkills.lowestScoringDomains.map((d, idx) => (
                <div key={idx} className="p-3 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-[#172033] dark:text-white">{d.category} Interview</p>
                    <p className="text-[11px] text-[#536179] dark:text-slate-400">{d.session_count} student attempts</p>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-amber-600 dark:text-amber-400">{d.avg_score}/10</span>
                    <p className="text-[10px] text-[#718096] dark:text-slate-500">Avg Performance</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-[#536179] dark:text-slate-500 py-6 text-center">No low-scoring skill deficits identified.</p>
            )}
          </div>
        </div>

        {/* Speech & Communication Diagnostics */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400" /> Speech & Communication Diagnostics
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Aggregated communication metrics across student answers</p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center pt-2">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#536179] dark:text-slate-400">Speaking Pace</p>
              <p className="text-2xl font-black text-[#5145E5] dark:text-cyan-300 mt-1">{weakSkills?.speechCommunication?.avg_wpm || 130} <span className="text-xs font-normal text-[#536179] dark:text-slate-400">WPM</span></p>
              <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Optimal: 120-150</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#536179] dark:text-slate-400">Avg Filler Words</p>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-300 mt-1">{weakSkills?.speechCommunication?.avg_filler_words || 2.4}</p>
              <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Per question</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
              <p className="text-[10px] uppercase font-bold text-[#536179] dark:text-slate-400">Eye Contact</p>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-300 mt-1">{weakSkills?.speechCommunication?.avg_eye_contact || 82}%</p>
              <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Camera engagement</p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-purple-50 dark:bg-indigo-500/10 border border-purple-200 dark:border-indigo-500/20 text-xs text-purple-900 dark:text-indigo-300">
            <strong>Proctoring Notice:</strong> AI assessments serve as formative practice feedback for candidate development. They are not automated hiring decisions.
          </div>
        </div>
      </div>

      {/* Mock Interviews Detailed Reports Table */}
      <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden space-y-3 p-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#172033] dark:text-white">Student Mock Interview Reports</h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Real-time transcripts, categories and AI evaluations</p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search reports..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
            />
          </div>
        </div>

        {filteredInterviews.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#536179] dark:text-slate-500">No mock interviews matched your search.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 px-3">Candidate</th>
                  <th className="py-2.5 px-3">Interview Category</th>
                  <th className="py-2.5 px-3">Role & Dept</th>
                  <th className="py-2.5 px-3 text-center">Score</th>
                  <th className="py-2.5 px-3 text-center">Duration</th>
                  <th className="py-2.5 px-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                {filteredInterviews.slice(0, 30).map(i => (
                  <tr key={i.session_id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-[#172033] dark:text-white">{i.student_name}</p>
                      <p className="text-[#536179] dark:text-slate-400 text-[11px]">{i.student_email}</p>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-[#172033] dark:text-slate-200">
                      {i.category}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="text-[#172033] dark:text-slate-300">{i.role}</p>
                      <p className="text-[#536179] dark:text-slate-500 text-[11px]">{i.department_name}</p>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded font-bold text-xs ${
                        i.overall_score >= 8.5 ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-transparent' :
                        i.overall_score >= 7.0 ? 'bg-indigo-50 dark:bg-indigo-500/20 text-[#5145E5] dark:text-indigo-300 border border-indigo-200 dark:border-transparent' :
                        i.overall_score >= 5.0 ? 'bg-yellow-50 dark:bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 border border-yellow-200 dark:border-transparent' :
                        'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-transparent'
                      }`}>
                        {i.overall_score}/10
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center text-[#536179] dark:text-slate-400">
                      {i.duration_minutes ? `${i.duration_minutes}m` : '15m'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[#718096] dark:text-slate-500">
                      {new Date(i.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
