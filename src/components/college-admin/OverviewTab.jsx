import React, { useState, useEffect } from 'react';
import { 
  Building2, Users, Layers, ShieldCheck, GraduationCap, 
  Activity, Star, Code2, Target, Briefcase, Calendar, 
  MessageSquare, Loader2, ArrowUpRight, TrendingUp, CheckCircle2,
  FileSpreadsheet, Award, BrainCircuit, Bell
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, 
  PieChart, Pie, Cell, AreaChart, Area, Legend, CartesianGrid 
} from 'recharts';
import { fetchCollegeAdminApi } from './adminApi';
import { useTheme } from '../../context/ThemeContext';

export default function OverviewTab({ college, onNavigateTab }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [deptAnalytics, setDeptAnalytics] = useState([]);
  const [batchAnalytics, setBatchAnalytics] = useState([]);
  const [activity, setActivity] = useState([]);

  const loadOverview = async () => {
    try {
      setLoading(true);
      setError('');
      const [ov, depts, batches, acts] = await Promise.all([
        fetchCollegeAdminApi('/analytics/overview').catch(() => null),
        fetchCollegeAdminApi('/analytics/departments').catch(() => []),
        fetchCollegeAdminApi('/analytics/batches').catch(() => []),
        fetchCollegeAdminApi('/analytics/activity').catch(() => [])
      ]);
      setOverview(ov);
      setDeptAnalytics(depts || []);
      setBatchAnalytics(batches || []);
      setActivity(acts || []);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-[#5145E5] dark:text-indigo-400" />
        <p className="text-xs text-[#536179] dark:text-slate-400 font-semibold tracking-wider uppercase">Loading Institutional Overview...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-[#DC2626] dark:text-rose-300 space-y-2">
        <p className="font-bold text-sm">Dashboard Error</p>
        <p className="text-xs">{error}</p>
        <button onClick={loadOverview} className="px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 text-xs font-semibold">
          Retry
        </button>
      </div>
    );
  }

  const placementFunnelData = [
    { name: 'Applied', value: overview?.placements?.totalApplications || 0, color: '#5145E5' },
    { name: 'Shortlisted', value: overview?.placements?.totalShortlisted || 0, color: '#D97706' },
    { name: 'Offered', value: overview?.placements?.totalOffered || 0, color: '#059669' }
  ];

  return (
    <div className="space-y-6">
      {/* College Identity Banner */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-white via-[#F5F7FC] to-[#EDE9FE]/50 dark:from-indigo-950/60 dark:via-slate-900/90 dark:to-purple-950/60 border border-[#DCE2EF] dark:border-white/10 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EDE9FE] dark:bg-indigo-600/20 border border-[#DDD6FE] dark:border-indigo-500/30 flex items-center justify-center text-[#5145E5] dark:text-indigo-400">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-[#172033] dark:text-white tracking-tight">{college?.name || 'College Dashboard'}</h2>
              <div className="flex items-center gap-3 text-xs text-[#536179] dark:text-slate-400 mt-1">
                <span className="font-mono bg-white dark:bg-white/5 px-2 py-0.5 rounded border border-[#DCE2EF] dark:border-white/10 text-[#172033] dark:text-slate-300">
                  Code: {college?.code || 'CAMPUS'}
                </span>
                {college?.official_email_domain && (
                  <span className="text-[#5145E5] dark:text-indigo-400 font-bold">Domain: @{college.official_email_domain}</span>
                )}
                <span className="inline-flex items-center gap-1 text-[#059669] dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Institution Active
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Module Shortcuts */}
        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => onNavigateTab('students')}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F7FC] dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-200 flex items-center gap-1.5 transition-all shadow-sm"
          >
            <GraduationCap className="w-3.5 h-3.5 text-[#5145E5] dark:text-indigo-400" />
            <span>Manage Students</span>
          </button>
          <button 
            onClick={() => onNavigateTab('placements')}
            className="px-3.5 py-2 rounded-xl bg-[#EDE9FE] hover:bg-[#DDD6FE] dark:bg-indigo-600/30 dark:hover:bg-indigo-600/50 border border-[#DDD6FE] dark:border-indigo-500/30 text-xs font-bold text-[#5145E5] dark:text-indigo-200 flex items-center gap-1.5 transition-all"
          >
            <Briefcase className="w-3.5 h-3.5 text-[#5145E5] dark:text-indigo-400" />
            <span>Placement Drives</span>
          </button>
          <button 
            onClick={() => onNavigateTab('bulk-provision')}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-[#059669] dark:text-emerald-300 flex items-center gap-1.5 transition-all"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#059669] dark:text-emerald-400" />
            <span>Bulk Onboard</span>
          </button>
          <button 
            onClick={() => onNavigateTab('notices')}
            className="px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-600/20 dark:hover:bg-purple-600/30 border border-purple-200 dark:border-purple-500/30 text-xs font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1.5 transition-all"
          >
            <Bell className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            <span>Post Notice</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Total Students */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Total Students</span>
            <div className="p-1.5 rounded-lg bg-[#EDE9FE] dark:bg-indigo-500/10 text-[#5145E5] dark:text-indigo-400">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#172033] dark:text-white">{overview?.students || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Enrolled candidates</p>
          </div>
        </div>

        {/* Faculty Members */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Faculty Members</span>
            <div className="p-1.5 rounded-lg bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#172033] dark:text-white">{overview?.tutors || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Assigned teachers</p>
          </div>
        </div>

        {/* Departments */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Departments</span>
            <div className="p-1.5 rounded-lg bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#172033] dark:text-white">{overview?.departments || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Academic branches</p>
          </div>
        </div>

        {/* Academic Batches */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Academic Batches</span>
            <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#172033] dark:text-white">{overview?.batches || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Active cohorts</p>
          </div>
        </div>

        {/* Pending Verification */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Pending Verification</span>
            <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-[#DC2626] dark:text-rose-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#DC2626] dark:text-rose-400">{overview?.pendingVerifications || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Need approval</p>
          </div>
        </div>

        {/* Active (7 Days) */}
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#536179] dark:text-slate-400">Active (7 Days)</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-[#059669] dark:text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-black text-[#059669] dark:text-emerald-400">{overview?.activeStudents || 0}</h3>
            <p className="text-[11px] text-[#718096] dark:text-slate-500 mt-0.5">Practicing members</p>
          </div>
        </div>
      </div>

      {/* Secondary Performance & Placement KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Placement Summary Card */}
        <div className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#536179] dark:text-slate-400">Placement Summary</span>
            </div>
            <span className="text-xs font-black px-2 py-0.5 rounded-full bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/20 dark:text-indigo-300">
              {overview?.placements?.placementRate || 0}% Placed
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center pt-2">
            <div className="p-2.5 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-transparent">
              <p className="text-[10px] text-[#536179] dark:text-slate-400 uppercase font-bold">Companies</p>
              <p className="text-base font-black text-[#172033] dark:text-white mt-0.5">{overview?.placements?.totalCompanies || 0}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-transparent">
              <p className="text-[10px] text-[#536179] dark:text-slate-400 uppercase font-bold">Drives</p>
              <p className="text-base font-black text-[#172033] dark:text-white mt-0.5">{overview?.placements?.totalDrives || 0}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/20">
              <p className="text-[10px] text-[#059669] dark:text-emerald-400 uppercase font-bold">Offers</p>
              <p className="text-base font-black text-[#059669] dark:text-emerald-300 mt-0.5">{overview?.placements?.totalOffered || 0}</p>
            </div>
          </div>
        </div>

        {/* Mock Interviews Card */}
        <div className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-amber-500 dark:text-yellow-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#536179] dark:text-slate-400">Mock Interviews</span>
            </div>
            <span className="text-xs font-bold text-amber-600 dark:text-yellow-400 flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500 dark:fill-yellow-400 dark:text-yellow-400" /> 
              {overview?.interviews?.averageScore ? `${overview.interviews.averageScore}/10` : 'N/A'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2">
            <div>
              <p className="text-2xl font-black text-[#172033] dark:text-white">{overview?.interviews?.total || 0}</p>
              <p className="text-xs text-[#536179] dark:text-slate-400">Total sessions completed</p>
            </div>
            <button 
              onClick={() => onNavigateTab('analytics')}
              className="px-3 py-1.5 rounded-xl bg-[#F5F7FC] hover:bg-[#EDE9FE] dark:bg-white/5 dark:hover:bg-white/10 text-xs font-bold text-[#5145E5] dark:text-slate-300 border border-[#DCE2EF] dark:border-white/10 flex items-center gap-1 transition-colors"
            >
              <span>View Reports</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Coding Sandbox Card */}
        <div className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#536179] dark:text-slate-400">Coding Sandbox</span>
            </div>
            <span className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
              {overview?.coding?.totalSolved || 0} Solved
            </span>
          </div>
          <div className="flex items-center justify-between pt-2">
            <div>
              <p className="text-2xl font-black text-[#172033] dark:text-white">{overview?.coding?.totalSolved || 0}</p>
              <p className="text-xs text-[#536179] dark:text-slate-400">Problems mastered</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-[#536179] dark:text-slate-300">Daily Goal Rate</p>
              <p className="text-xs text-[#5145E5] dark:text-indigo-400 font-black">{Math.round(overview?.dailyTask?.completionRate || 0)}%</p>
            </div>
          </div>
        </div>

        {/* Aptitude Tests Card */}
        <div className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-[#536179] dark:text-slate-400">Aptitude Tests</span>
            </div>
            <span className="text-xs font-bold text-purple-700 dark:text-purple-400">
              {overview?.aptitude?.averageScore ? `${Math.round(overview.aptitude.averageScore)}% Avg` : 'N/A'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2">
            <div>
              <p className="text-2xl font-black text-[#172033] dark:text-white">{overview?.aptitude?.totalSessions || 0}</p>
              <p className="text-xs text-[#536179] dark:text-slate-400">Quizzes evaluated</p>
            </div>
            <button 
              onClick={() => onNavigateTab('analytics')}
              className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-500/10 dark:hover:bg-purple-500/20 text-purple-700 dark:text-purple-300 text-xs font-bold border border-purple-200 dark:border-purple-500/30 flex items-center gap-1 transition-colors"
            >
              <span>Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Department Distribution Chart */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Department Distribution
              </h3>
              <p className="text-xs text-[#536179] dark:text-slate-400">Students and faculty enrolled per department</p>
            </div>
            <button onClick={() => onNavigateTab('departments')} className="text-xs text-[#5145E5] dark:text-indigo-400 hover:underline font-bold flex items-center gap-1">
              <span>All Depts</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64">
            {deptAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptAnalytics} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke={isDark ? "rgba(255,255,255,0.06)" : "#E2E8F0"} strokeDasharray="3 3" />
                  <XAxis dataKey="code" stroke={isDark ? "#94a3b8" : "#536179"} fontSize={11} tickLine={false} />
                  <YAxis stroke={isDark ? "#94a3b8" : "#536179"} fontSize={11} tickLine={false} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: isDark ? '#0f172a' : '#FFFFFF', 
                      borderColor: isDark ? '#334155' : '#DCE2EF', 
                      borderRadius: '12px', 
                      fontSize: '12px',
                      color: isDark ? '#FFFFFF' : '#172033',
                      boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 16px rgba(23,32,51,0.08)'
                    }} 
                    itemStyle={{ color: isDark ? '#FFFFFF' : '#172033' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px', color: isDark ? '#cbd5e1' : '#536179' }} />
                  <Bar dataKey="students" name="Students" fill="#5145E5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="faculty" name="Faculty" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#718096] dark:text-slate-500">No department data available.</div>
            )}
          </div>
        </div>

        {/* Batch-wise Performance Chart */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500 dark:text-amber-400" /> Batch-wise Performance
              </h3>
              <p className="text-xs text-[#536179] dark:text-slate-400">Enrolled students and solved coding challenges</p>
            </div>
            <button onClick={() => onNavigateTab('batches')} className="text-xs text-[#5145E5] dark:text-indigo-400 hover:underline font-bold flex items-center gap-1">
              <span>All Batches</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64">
            {batchAnalytics.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={batchAnalytics.slice(0, 8)} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke={isDark ? "rgba(255,255,255,0.06)" : "#E2E8F0"} strokeDasharray="3 3" />
                  <XAxis dataKey="batchName" stroke={isDark ? "#94a3b8" : "#536179"} fontSize={11} tickLine={false} />
                  <YAxis stroke={isDark ? "#94a3b8" : "#536179"} fontSize={11} tickLine={false} />
                  <Tooltip 
                    contentStyle={{ 
                      backgroundColor: isDark ? '#0f172a' : '#FFFFFF', 
                      borderColor: isDark ? '#334155' : '#DCE2EF', 
                      borderRadius: '12px', 
                      fontSize: '12px',
                      color: isDark ? '#FFFFFF' : '#172033',
                      boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 16px rgba(23,32,51,0.08)'
                    }} 
                    itemStyle={{ color: isDark ? '#FFFFFF' : '#172033' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px', color: isDark ? '#cbd5e1' : '#536179' }} />
                  <Bar dataKey="students" name="Students" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="codingSolved" name="Coding Solved" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#718096] dark:text-slate-500">No batch data available.</div>
            )}
          </div>
        </div>
      </div>

      {/* Placement Funnel & Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Placement Pipeline Breakdown */}
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4 shadow-sm">
          <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Placement Funnel
          </h3>
          <p className="text-xs text-[#536179] dark:text-slate-400">Candidate progression from application to offer</p>

          <div className="h-52 flex items-center justify-center">
            {overview?.placements?.totalApplications > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={placementFunnelData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {placementFunnelData.map((entry, index) => (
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
                      boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.4)' : '0 4px 16px rgba(23,32,51,0.08)'
                    }} 
                    itemStyle={{ color: isDark ? '#FFFFFF' : '#172033' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-center text-xs text-[#718096] dark:text-slate-500 py-10">No placement applications yet.</div>
            )}
          </div>

          <div className="space-y-2 pt-1 border-t border-[#DCE2EF] dark:border-white/5">
            {placementFunnelData.map((item) => (
              <div key={item.name} className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-[#536179] dark:text-slate-300 font-medium">{item.name}</span>
                </div>
                <span className="font-bold text-[#172033] dark:text-white">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Institutional Activity Feed */}
        <div className="lg:col-span-2 glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#059669] dark:text-emerald-400" /> Recent Campus Activity
              </h3>
              <p className="text-xs text-[#536179] dark:text-slate-400">Latest student mock interviews, coding solves and aptitude tests</p>
            </div>
            <span className="text-xs text-[#718096] dark:text-slate-500 font-semibold">Live stream</span>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {activity.length > 0 ? (
              activity.slice(0, 10).map((act, i) => (
                <div key={i} className="p-3 rounded-2xl bg-[#F5F7FC] hover:bg-[#EDE9FE]/40 dark:bg-white/5 dark:hover:bg-white/[0.08] transition-colors flex items-center justify-between border border-[#DCE2EF] dark:border-white/5">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      act.type === 'INTERVIEW' ? 'bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/20 dark:text-indigo-400' :
                      act.type === 'CODING' ? 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-400' :
                      'bg-purple-50 text-purple-700 dark:bg-purple-500/20 dark:text-purple-400'
                    }`}>
                      {act.type === 'INTERVIEW' && <MessageSquare className="w-4 h-4" />}
                      {act.type === 'CODING' && <Code2 className="w-4 h-4" />}
                      {act.type === 'APTITUDE' && <BrainCircuit className="w-4 h-4" />}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#172033] dark:text-white">{act.studentName}</p>
                      <p className="text-[11px] text-[#536179] dark:text-slate-400">{act.title}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    {act.score !== null && act.score !== undefined && (
                      <span className="text-xs font-black text-amber-600 dark:text-yellow-400 block">{act.score}/10</span>
                    )}
                    <span className="text-[10px] text-[#718096] dark:text-slate-500 font-medium">
                      {new Date(act.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center text-xs text-[#718096] dark:text-slate-500">No recent activity recorded.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
