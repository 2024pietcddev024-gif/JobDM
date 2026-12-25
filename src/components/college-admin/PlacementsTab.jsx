import React, { useState, useEffect } from 'react';
import { 
  Briefcase, Plus, Search, Filter, Edit2, Trash2, 
  CheckCircle, XCircle, Loader2, Calendar, Users, 
  Building2, MapPin, ExternalLink, Clock, Check, X,
  AlertTriangle, FileText
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function PlacementsTab({ college, onRefreshData }) {
  const [subTab, setSubTab] = useState('drives'); // 'drives', 'companies', 'applications', 'interviews'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Data states
  const [companies, setCompanies] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [interviews, setInterviews] = useState([]);

  // Search & Filter
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals
  const [showAddCompanyModal, setShowAddCompanyModal] = useState(false);
  const [showEditCompanyModal, setShowEditCompanyModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [companyForm, setCompanyForm] = useState({
    company_name: '',
    industry: 'Technology & Software',
    recruiter_name: '',
    recruiter_email: '',
    partnership_status: 'ACTIVE',
    tier: 'TIER_1',
    website: '',
    notes: '',
    mou_signed: true
  });

  const [showAddJobModal, setShowAddJobModal] = useState(false);
  const [showEditJobModal, setShowEditJobModal] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [jobForm, setJobForm] = useState({
    title: '',
    company_name: '',
    partner_company_id: '',
    target_domain: 'SOFTWARE_DEVELOPMENT',
    job_type: 'Full Time',
    workplace_type: 'Hybrid',
    location: 'Campus / Hybrid',
    min_cgpa: '6.5',
    min_interview_score: '7.0',
    min_coding_solved: '10',
    skills: 'JavaScript, Python, React',
    description: '',
    deadline: ''
  });

  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [schedulingApp, setSchedulingApp] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({
    schedule_time: '',
    stage: 'ROUND_1',
    notes: ''
  });

  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadAllPlacementData = async () => {
    try {
      setLoading(true);
      setError('');
      const [comps, jbs, apps, ints] = await Promise.all([
        fetchCollegeAdminApi('/companies').catch(() => []),
        fetchCollegeAdminApi('/jobs').catch(() => []),
        fetchCollegeAdminApi('/applications').catch(() => []),
        fetchCollegeAdminApi('/interviews').catch(() => [])
      ]);
      setCompanies(comps || []);
      setJobs(jbs || []);
      setApplications(apps || []);
      setInterviews(ints || []);
    } catch (err) {
      setError(err.message || 'Failed to load placement data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllPlacementData();
  }, []);

  // Company Actions
  const handleCreateCompany = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/companies', 'POST', companyForm);
      setShowAddCompanyModal(false);
      setCompanyForm({ company_name: '', industry: 'Technology & Software', recruiter_name: '', recruiter_email: '', partnership_status: 'ACTIVE', tier: 'TIER_1', website: '', notes: '', mou_signed: true });
      loadAllPlacementData();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to add company');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateCompany = async (e) => {
    e.preventDefault();
    if (!editingCompany) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/companies/${editingCompany.id}`, 'PUT', editingCompany);
      setShowEditCompanyModal(false);
      setEditingCompany(null);
      loadAllPlacementData();
    } catch (err) {
      setFormError(err.message || 'Failed to update company');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleCompanyApproval = async (comp) => {
    try {
      await fetchCollegeAdminApi(`/companies/${comp.id}/approval`, 'PATCH', {
        is_approved: !comp.is_approved
      });
      loadAllPlacementData();
    } catch (err) {
      alert(err.message || 'Failed to update company approval');
    }
  };

  const handleDeleteCompany = async (comp) => {
    if (!window.confirm(`Delete partner company ${comp.company_name}?`)) return;
    try {
      await fetchCollegeAdminApi(`/companies/${comp.id}`, 'DELETE');
      loadAllPlacementData();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Failed to delete company');
    }
  };

  // Job / Drive Actions
  const handleCreateJob = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/jobs', 'POST', jobForm);
      setShowAddJobModal(false);
      setJobForm({
        title: '', company_name: '', partner_company_id: '',
        target_domain: 'SOFTWARE_DEVELOPMENT', job_type: 'Full Time',
        workplace_type: 'Hybrid', location: 'Campus / Hybrid',
        min_cgpa: '6.5', min_interview_score: '7.0', min_coding_solved: '10',
        skills: 'JavaScript, Python, React', description: '', deadline: ''
      });
      loadAllPlacementData();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to create placement drive');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateJob = async (e) => {
    e.preventDefault();
    if (!editingJob) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/jobs/${editingJob.id}`, 'PATCH', editingJob);
      setShowEditJobModal(false);
      setEditingJob(null);
      loadAllPlacementData();
    } catch (err) {
      setFormError(err.message || 'Failed to update drive');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteJob = async (job) => {
    if (!window.confirm(`Delete drive ${job.title} (${job.company_name})?`)) return;
    try {
      await fetchCollegeAdminApi(`/jobs/${job.id}`, 'DELETE');
      loadAllPlacementData();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Failed to delete drive');
    }
  };

  // Application Status & Interview Scheduling
  const handleUpdateApplicationStatus = async (appId, newStatus) => {
    try {
      await fetchCollegeAdminApi(`/applications/${appId}/status`, 'PATCH', { status: newStatus });
      loadAllPlacementData();
    } catch (err) {
      alert(err.message || 'Failed to update application status');
    }
  };

  const handleScheduleInterview = async (e) => {
    e.preventDefault();
    if (!schedulingApp) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/applications/${schedulingApp.application_id}/schedule`, 'POST', scheduleForm);
      setShowScheduleModal(false);
      setSchedulingApp(null);
      setScheduleForm({ schedule_time: '', stage: 'ROUND_1', notes: '' });
      loadAllPlacementData();
    } catch (err) {
      setFormError(err.message || 'Failed to schedule interview');
    } finally {
      setFormSubmitting(false);
    }
  };

  // High-level placement stats
  const totalOffers = applications.filter(a => a.status === 'OFFERED').length;
  const totalShortlisted = applications.filter(a => a.status === 'SHORTLISTED' || a.status === 'INTERVIEW_SCHEDULED').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-[#5145E5] dark:text-indigo-400" /> Placement Management & Campus Drives
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Manage partner recruiters, placement drives, applications, and interview scheduling
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => { setShowAddCompanyModal(true); setFormError(''); }}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-200 flex items-center gap-1.5 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <span>Add Partner Company</span>
          </button>
          <button
            onClick={() => { setShowAddJobModal(true); setFormError(''); }}
            className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Publish Placement Drive</span>
          </button>
        </div>
      </div>

      {/* Placement KPI Banner */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10">
          <p className="text-xs font-semibold text-[#536179] dark:text-slate-400">Partner Companies</p>
          <p className="text-2xl font-black text-[#172033] dark:text-white mt-1">{companies.length}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Approved recruiters</p>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10">
          <p className="text-xs font-semibold text-[#536179] dark:text-slate-400">Active Drives</p>
          <p className="text-2xl font-black text-[#5145E5] dark:text-indigo-400 mt-1">{jobs.filter(j => j.status === 'OPEN').length}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Open for applications</p>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10">
          <p className="text-xs font-semibold text-[#536179] dark:text-slate-400">Applications</p>
          <p className="text-2xl font-black text-[#172033] dark:text-slate-200 mt-1">{applications.length}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">Submitted resumes</p>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10">
          <p className="text-xs font-semibold text-[#536179] dark:text-slate-400">Shortlisted</p>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{totalShortlisted}</p>
          <p className="text-[10px] text-[#718096] dark:text-slate-500 mt-0.5">In interview rounds</p>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-950/20">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">Total Offers Made</p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-300 mt-1">{totalOffers}</p>
          <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400/70 mt-0.5">Placed candidates</p>
        </div>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex border-b border-[#DCE2EF] dark:border-white/10 gap-2">
        {[
          { id: 'drives', label: `Placement Drives (${jobs.length})`, icon: Briefcase },
          { id: 'companies', label: `Partner Companies (${companies.length})`, icon: Building2 },
          { id: 'applications', label: `Applications (${applications.length})`, icon: Users },
          { id: 'interviews', label: `Scheduled Interviews (${interviews.length})`, icon: Calendar }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => { setSubTab(tab.id); setSearch(''); }}
              className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 ${
                isActive
                  ? 'border-[#5145E5] text-[#5145E5] bg-[#EDE9FE]/50 dark:border-indigo-500 dark:text-white dark:bg-white/5'
                  : 'border-transparent text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-VIEW 1: PLACEMENT DRIVES */}
      {subTab === 'drives' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {jobs.map(job => (
              <div key={job.id} className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between space-y-4 hover:border-[#5145E5]/40 transition-all">
                <div>
                  <div className="flex justify-between items-start">
                    <div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        job.status === 'OPEN' ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-transparent' : 'bg-slate-100 dark:bg-slate-800 text-[#536179] dark:text-slate-400'
                      }`}>
                        {job.status}
                      </span>
                      <h3 className="text-base font-bold text-[#172033] dark:text-white mt-2">{job.title}</h3>
                      <p className="text-xs text-[#5145E5] dark:text-indigo-400 font-semibold">{job.company_name}</p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => { setEditingJob({ ...job }); setFormError(''); setShowEditJobModal(true); }}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-[#536179] dark:text-slate-300 transition-colors"
                        title="Edit Drive"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteJob(job)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                        title="Delete Drive"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-[#536179] dark:text-slate-400">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#718096] dark:text-slate-500" />
                      <span>{job.location} • {job.workplace_type} ({job.job_type})</span>
                    </p>
                    <p className="text-[11px] text-[#536179] dark:text-slate-400">
                      Domain: <strong className="text-[#172033] dark:text-slate-200">{job.target_domain}</strong>
                    </p>
                    <p className="text-[11px] text-[#536179] dark:text-slate-400">
                      Min CGPA: <strong className="text-amber-600 dark:text-amber-300">{job.min_cgpa || '6.0'}</strong>
                      {job.min_interview_score && ` • Min AI Score: ${job.min_interview_score}/10`}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#172033] dark:text-white">{job.total_applications || 0}</span>
                    <span className="text-[#536179] dark:text-slate-500 ml-1">Applicants</span>
                  </div>
                  <button
                    onClick={() => { setSubTab('applications'); }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-[#172033] dark:text-slate-300 font-semibold text-[11px] border border-[#DCE2EF] dark:border-transparent transition-colors"
                  >
                    View Applications
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: PARTNER COMPANIES */}
      {subTab === 'companies' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {companies.map(comp => (
              <div key={comp.id} className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                        {comp.tier || 'TIER_1'}
                      </span>
                      <h3 className="text-base font-bold text-[#172033] dark:text-white mt-2">{comp.company_name}</h3>
                      <p className="text-xs text-[#536179] dark:text-slate-400">{comp.industry}</p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => { setEditingCompany({ ...comp }); setShowEditCompanyModal(true); }}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-[#536179] dark:text-slate-300 transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteCompany(comp)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-[#DCE2EF] dark:border-white/5 text-xs space-y-1">
                    <p className="text-[#536179] dark:text-slate-400">Recruiter: <strong className="text-[#172033] dark:text-white">{comp.recruiter_name || 'N/A'}</strong></p>
                    <p className="text-[#536179] dark:text-slate-400">Contact: <strong className="text-[#5145E5] dark:text-indigo-400">{comp.recruiter_email || 'N/A'}</strong></p>
                    {comp.website && (
                      <a href={comp.website} target="_blank" rel="noopener noreferrer" className="text-[#5145E5] dark:text-indigo-400 flex items-center gap-1 text-[11px] mt-1 hover:underline">
                        <span>Visit Website</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/5 flex items-center justify-between">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    comp.is_approved ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-transparent' : 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-transparent'
                  }`}>
                    {comp.is_approved ? 'Campus Approved' : 'Hidden'}
                  </span>

                  <button
                    onClick={() => handleToggleCompanyApproval(comp)}
                    className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-[#172033] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent transition-colors"
                  >
                    {comp.is_approved ? 'Revoke Approval' : 'Approve'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-VIEW 3: STUDENT APPLICATIONS */}
      {subTab === 'applications' && (
        <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden">
          {applications.length === 0 ? (
            <div className="p-16 text-center text-xs text-[#536179] dark:text-slate-500">No student applications submitted yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Candidate</th>
                    <th className="py-3 px-4">Drive & Company</th>
                    <th className="py-3 px-4">Roll & Dept</th>
                    <th className="py-3 px-4 text-center">AI Mock Score</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                  {applications.map(app => (
                    <tr key={app.application_id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-bold text-[#172033] dark:text-white text-sm">{app.candidate_name}</p>
                        <p className="text-[#536179] dark:text-slate-400 text-[11px]">{app.candidate_email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#172033] dark:text-slate-200">{app.job_title}</p>
                        <p className="text-[#5145E5] dark:text-indigo-400 text-[11px]">{app.company_name}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-mono text-[#5145E5] dark:text-indigo-300">{app.roll_number || 'N/A'}</p>
                        <p className="text-[#536179] dark:text-slate-500 text-[11px]">{app.department_name}</p>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-amber-600 dark:text-yellow-400">
                        {app.avg_interview_score ? `${app.avg_interview_score}/10` : 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={app.status}
                          onChange={(e) => handleUpdateApplicationStatus(app.application_id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                        >
                          <option value="APPLIED">Applied</option>
                          <option value="SHORTLISTED">Shortlisted</option>
                          <option value="INTERVIEW_SCHEDULED">Interview Scheduled</option>
                          <option value="OFFERED">Offered</option>
                          <option value="REJECTED">Rejected</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setSchedulingApp(app);
                            setScheduleForm({ schedule_time: '', stage: 'ROUND_1', notes: '' });
                            setFormError('');
                            setShowScheduleModal(true);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#EDE9FE] hover:bg-[#DDD6FE] dark:bg-indigo-600/30 dark:hover:bg-indigo-600/50 text-[#5145E5] dark:text-indigo-300 font-bold text-xs border border-[#DDD6FE] dark:border-indigo-500/30 transition-colors"
                        >
                          Schedule Interview
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 4: SCHEDULED INTERVIEWS */}
      {subTab === 'interviews' && (
        <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden">
          {interviews.length === 0 ? (
            <div className="p-16 text-center text-xs text-[#536179] dark:text-slate-500">No campus interviews scheduled yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Candidate</th>
                    <th className="py-3 px-4">Company & Role</th>
                    <th className="py-3 px-4">Scheduled Date & Time</th>
                    <th className="py-3 px-4">Stage</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                  {interviews.map(i => (
                    <tr key={i.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                      <td className="py-3 px-4">
                        <p className="font-bold text-[#172033] dark:text-white">{i.candidate_name}</p>
                        <p className="text-[#536179] dark:text-slate-400 text-[11px]">{i.candidate_email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#172033] dark:text-slate-200">{i.job_title}</p>
                        <p className="text-[#5145E5] dark:text-indigo-400 text-[11px]">{i.company_name}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#172033] dark:text-slate-300">
                        {new Date(i.schedule_time).toLocaleString()}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-[10px] font-bold text-[#172033] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent">
                          {i.stage}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#EDE9FE] dark:bg-indigo-500/20 text-[#5145E5] dark:text-indigo-300 border border-[#DDD6FE] dark:border-transparent">
                          {i.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: PUBLISH DRIVE */}
      {showAddJobModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> Publish Campus Placement Drive
              </h3>
              <button onClick={() => setShowAddJobModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">{formError}</div>
            )}

            <form onSubmit={handleCreateJob} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Drive / Position Title *</label>
                <input
                  type="text"
                  required
                  value={jobForm.title}
                  onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                  placeholder="e.g. Graduate Software Engineer"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Partner Company *</label>
                  <select
                    value={jobForm.partner_company_id}
                    onChange={(e) => {
                      const comp = companies.find(c => c.id === e.target.value);
                      setJobForm({
                        ...jobForm,
                        partner_company_id: e.target.value,
                        company_name: comp?.company_name || jobForm.company_name
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Select Company</option>
                    {companies.map(c => (
                      <option key={c.id} value={c.id}>{c.company_name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Company Name</label>
                  <input
                    type="text"
                    required
                    value={jobForm.company_name}
                    onChange={(e) => setJobForm({ ...jobForm, company_name: e.target.value })}
                    placeholder="e.g. Microsoft"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Target Domain</label>
                  <select
                    value={jobForm.target_domain}
                    onChange={(e) => setJobForm({ ...jobForm, target_domain: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="SOFTWARE_DEVELOPMENT">Software Development</option>
                    <option value="FRONTEND">Frontend Engineering</option>
                    <option value="BACKEND">Backend Engineering</option>
                    <option value="DATA_SCIENCE">Data Science & AI</option>
                    <option value="DEVOPS">DevOps & Cloud</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Workplace Type</label>
                  <select
                    value={jobForm.workplace_type}
                    onChange={(e) => setJobForm({ ...jobForm, workplace_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="Onsite">Onsite</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Min CGPA</label>
                  <input
                    type="number"
                    step="0.1"
                    value={jobForm.min_cgpa}
                    onChange={(e) => setJobForm({ ...jobForm, min_cgpa: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Min AI Score</label>
                  <input
                    type="number"
                    step="0.5"
                    value={jobForm.min_interview_score}
                    onChange={(e) => setJobForm({ ...jobForm, min_interview_score: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Deadline</label>
                  <input
                    type="date"
                    value={jobForm.deadline}
                    onChange={(e) => setJobForm({ ...jobForm, deadline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Required Skills</label>
                <input
                  type="text"
                  value={jobForm.skills}
                  onChange={(e) => setJobForm({ ...jobForm, skills: e.target.value })}
                  placeholder="e.g. Python, SQL, REST APIs"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddJobModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Publish Drive</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD COMPANY */}
      {showAddCompanyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-500 dark:text-amber-400" /> Add Partner Hiring Company
              </h3>
              <button onClick={() => setShowAddCompanyModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  value={companyForm.company_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })}
                  placeholder="e.g. Google India"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Industry</label>
                  <input
                    type="text"
                    value={companyForm.industry}
                    onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                    placeholder="e.g. Software, Finance"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Tier</label>
                  <select
                    value={companyForm.tier}
                    onChange={(e) => setCompanyForm({ ...companyForm, tier: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="TIER_1">Tier 1 (Dream)</option>
                    <option value="TIER_2">Tier 2</option>
                    <option value="TIER_3">Tier 3</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Recruiter Name</label>
                  <input
                    type="text"
                    value={companyForm.recruiter_name}
                    onChange={(e) => setCompanyForm({ ...companyForm, recruiter_name: e.target.value })}
                    placeholder="e.g. Aditi Roy"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Recruiter Email</label>
                  <input
                    type="email"
                    value={companyForm.recruiter_email}
                    onChange={(e) => setCompanyForm({ ...companyForm, recruiter_email: e.target.value })}
                    placeholder="e.g. aditi@google.com"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Website URL</label>
                <input
                  type="url"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddCompanyModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white shadow-lg shadow-amber-600/30 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Save Partner</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SCHEDULE INTERVIEW */}
      {showScheduleModal && schedulingApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> Schedule Campus Interview
              </h3>
              <button onClick={() => setShowScheduleModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 text-xs space-y-1">
              <p className="text-[#536179] dark:text-slate-400">Candidate: <strong className="text-[#172033] dark:text-white">{schedulingApp.candidate_name}</strong></p>
              <p className="text-[#536179] dark:text-slate-400">Drive: <strong className="text-[#5145E5] dark:text-indigo-300">{schedulingApp.job_title} ({schedulingApp.company_name})</strong></p>
            </div>

            <form onSubmit={handleScheduleInterview} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Interview Date & Time *</label>
                <input
                  type="datetime-local"
                  required
                  value={scheduleForm.schedule_time}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, schedule_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Interview Stage</label>
                <select
                  value={scheduleForm.stage}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, stage: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="ROUND_1">Round 1 (Technical Screening)</option>
                  <option value="ROUND_2">Round 2 (System Design / Coding)</option>
                  <option value="FINAL_HR">Final HR & Cultural Fit</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Venue / Online Link & Instructions</label>
                <textarea
                  rows={3}
                  value={scheduleForm.notes}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, notes: e.target.value })}
                  placeholder="e.g. Campus Placement Cell Room 302 or Google Meet Link"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calendar className="w-3.5 h-3.5" />}
                  <span>Confirm Schedule</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
