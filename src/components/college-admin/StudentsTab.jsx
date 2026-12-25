import React, { useState, useEffect, useMemo } from 'react';
import { 
  GraduationCap, Plus, Search, Filter, Edit2, Trash2, 
  CheckCircle, XCircle, Loader2, Download, Eye, Key, 
  RefreshCw, MessageSquare, Code2, BrainCircuit, Star, 
  Briefcase, Mail, Send, Copy, AlertTriangle, X
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function StudentsTab({ departments = [], batches = [], onNavigateTab }) {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedBatch, setSelectedBatch] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportingStudent, setReportingStudent] = useState(null);
  const [studentReportData, setStudentReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    roll_number: '',
    department_id: '',
    batch_id: '',
    section: 'A',
    password: ''
  });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Password reset modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [customTempPassword, setCustomTempPassword] = useState('');
  const [resetResult, setResetResult] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);

  const loadStudents = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCollegeAdminApi('/students');
      setStudents(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const matchSearch = !search || 
        (s.full_name && s.full_name.toLowerCase().includes(search.toLowerCase())) ||
        (s.email && s.email.toLowerCase().includes(search.toLowerCase())) ||
        (s.roll_number && s.roll_number.toLowerCase().includes(search.toLowerCase()));

      const matchDept = !selectedDept || s.department_id === selectedDept;
      const matchBatch = !selectedBatch || s.batch_id === selectedBatch;
      const matchSection = !selectedSection || s.section === selectedSection;
      const matchStatus = selectedStatus === 'ALL' || s.status === selectedStatus;

      return matchSearch && matchDept && matchBatch && matchSection && matchStatus;
    });
  }, [students, search, selectedDept, selectedBatch, selectedSection, selectedStatus]);

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/students', 'POST', formData);
      setShowAddModal(false);
      setFormData({ full_name: '', email: '', roll_number: '', department_id: '', batch_id: '', section: 'A', password: '' });
      loadStudents();
    } catch (err) {
      setFormError(err.message || 'Failed to add student');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateStudent = async (e) => {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/students/${editingStudent.user_id}`, 'PATCH', {
        full_name: editingStudent.full_name,
        roll_number: editingStudent.roll_number,
        department_id: editingStudent.department_id || null,
        batch_id: editingStudent.batch_id || null,
        section: editingStudent.section || 'A'
      });
      setShowEditModal(false);
      setEditingStudent(null);
      loadStudents();
    } catch (err) {
      setFormError(err.message || 'Failed to update student');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleStatus = async (student) => {
    const newStatus = student.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const confirmMsg = `Are you sure you want to ${newStatus === 'INACTIVE' ? 'deactivate' : 'activate'} ${student.full_name}?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await fetchCollegeAdminApi(`/students/${student.user_id}/status`, 'PATCH', { status: newStatus });
      loadStudents();
    } catch (err) {
      alert(err.message || 'Failed to update student status');
    }
  };

  const handleViewReport = async (student) => {
    setReportingStudent(student);
    setShowReportModal(true);
    try {
      setReportLoading(true);
      const data = await fetchCollegeAdminApi(`/students/${student.user_id}/reports`);
      setStudentReportData(data);
    } catch (err) {
      console.error(err);
    } finally {
      setReportLoading(false);
    }
  };

  const handleExecuteReset = async () => {
    if (!resetTarget) return;
    try {
      setResetLoading(true);
      const res = await fetchCollegeAdminApi(`/users/${resetTarget.user_id}/reset-password`, 'POST', {
        temporary_password: customTempPassword || undefined
      });
      setResetResult(res);
    } catch (err) {
      alert(err.message || 'Failed to reset password');
    } finally {
      setResetLoading(false);
    }
  };

  // CSV Export Functionality
  const handleExportCSV = () => {
    if (students.length === 0) {
      alert('No students to export');
      return;
    }
    const headers = ['Full Name', 'Email', 'Roll Number', 'Department', 'Batch', 'Section', 'Status', 'Interviews Taken', 'Avg Score', 'Coding Solved', 'Enrolled Date'];
    const rows = filteredStudents.map(s => [
      `"${s.full_name || ''}"`,
      `"${s.email || ''}"`,
      `"${s.roll_number || ''}"`,
      `"${s.department_name || ''}"`,
      `"${s.batch_name || ''}"`,
      `"${s.section || 'A'}"`,
      `"${s.status || 'ACTIVE'}"`,
      s.interviews_count || 0,
      s.average_score || 'N/A',
      s.coding_solved || 0,
      `"${s.created_at ? new Date(s.created_at).toLocaleDateString() : ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `students_roster_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <GraduationCap className="w-6 h-6 text-[#5145E5] dark:text-indigo-400" /> Student Management
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Manage student roster, academic assignments, interview readiness, and accounts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F7FC] dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-200 flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => onNavigateTab('bulk-provision')}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-600/20 dark:hover:bg-emerald-600/30 border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold text-[#059669] dark:text-emerald-300 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 rotate-180" />
            <span>Bulk CSV Import</span>
          </button>

          <button
            onClick={() => { setShowAddModal(true); setFormError(''); }}
            className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-wrap gap-3 items-center justify-between shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by name, email, roll number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Department Filter */}
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="">All Departments</option>
            {departments.map(d => (
              <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
            ))}
          </select>

          {/* Batch Filter */}
          <select
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="">All Batches</option>
            {batches.map(b => (
              <option key={b.id} value={b.id}>{b.name} ({b.academic_year})</option>
            ))}
          </select>

          {/* Section Filter */}
          <select
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="">All Sections</option>
            <option value="A">Section A</option>
            <option value="B">Section B</option>
            <option value="C">Section C</option>
            <option value="D">Section D</option>
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      </div>

      {/* Students Data Table */}
      <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-16 space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-indigo-400" />
            <p className="text-xs text-[#536179] dark:text-slate-400 font-semibold">Loading student directory...</p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <GraduationCap className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No students found</p>
            <p className="text-xs text-[#718096] dark:text-slate-500 max-w-sm mx-auto">
              No student accounts matched your search criteria. Add students manually or import via bulk CSV onboarding.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-[#F5F7FC] dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Roll Number</th>
                  <th className="py-3 px-4">Department & Batch</th>
                  <th className="py-3 px-4">Section</th>
                  <th className="py-3 px-4 text-center">Interviews</th>
                  <th className="py-3 px-4 text-center">Avg Score</th>
                  <th className="py-3 px-4 text-center">Coding Solved</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                {filteredStudents.map((s) => (
                  <tr key={s.user_id} className="hover:bg-[#F5F7FC] dark:hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4">
                      <div>
                        <p className="font-bold text-[#172033] dark:text-white text-sm">{s.full_name}</p>
                        <p className="text-[#536179] dark:text-slate-400 text-[11px]">{s.email}</p>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#5145E5] dark:text-indigo-300">
                      {s.roll_number || <span className="text-[#718096] dark:text-slate-600 font-normal">Unassigned</span>}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#172033] dark:text-slate-200">{s.department_name || 'No Dept'}</p>
                      <p className="text-[#718096] dark:text-slate-500 text-[11px]">{s.batch_name || 'No Batch'}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 font-bold text-[#172033] dark:text-slate-300">
                        Sec {s.section || 'A'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-[#172033] dark:text-slate-200">
                      {s.interviews_count || 0}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {s.average_score !== null && s.average_score !== undefined ? (
                        <span className={`font-bold px-2 py-0.5 rounded ${
                          parseFloat(s.average_score) >= 7.5 ? 'bg-emerald-50 border border-emerald-200 text-[#059669] dark:bg-emerald-500/20 dark:border-emerald-500/30 dark:text-emerald-300' :
                          parseFloat(s.average_score) >= 5.0 ? 'bg-amber-50 border border-amber-200 text-amber-700 dark:bg-yellow-500/20 dark:border-yellow-500/30 dark:text-yellow-300' :
                          'bg-rose-50 border border-rose-200 text-[#DC2626] dark:bg-rose-500/20 dark:border-rose-500/30 dark:text-rose-300'
                        }`}>
                          {s.average_score}/10
                        </span>
                      ) : (
                        <span className="text-[#718096] dark:text-slate-600">N/A</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-cyan-700 dark:text-cyan-400">
                      {s.coding_solved || 0}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.status === 'ACTIVE' 
                          ? 'bg-emerald-50 text-[#059669] border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20' 
                          : 'bg-rose-50 text-[#DC2626] border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      }`}>
                        {s.status === 'ACTIVE' ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* View Report */}
                        <button
                          onClick={() => handleViewReport(s)}
                          title="View Performance Report"
                          className="p-1.5 rounded-lg bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5145E5] dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 dark:text-indigo-400 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {/* Reset Password */}
                        <button
                          onClick={() => {
                            setResetTarget(s);
                            setCustomTempPassword('');
                            setResetResult(null);
                            setShowResetModal(true);
                          }}
                          title="Reset Password & Email Credentials"
                          className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-600 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 dark:text-amber-400 transition-colors"
                        >
                          <Key className="w-4 h-4" />
                        </button>

                        {/* Edit Student */}
                        <button
                          onClick={() => {
                            setEditingStudent({ ...s });
                            setFormError('');
                            setShowEditModal(true);
                          }}
                          title="Edit Student Profile"
                          className="p-1.5 rounded-lg bg-[#F5F7FC] hover:bg-slate-200 text-[#536179] dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 transition-colors border border-[#DCE2EF] dark:border-transparent"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        {/* Deactivate / Activate */}
                        <button
                          onClick={() => handleToggleStatus(s)}
                          title={s.status === 'ACTIVE' ? 'Deactivate Student' : 'Activate Student'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            s.status === 'ACTIVE'
                              ? 'bg-rose-50 hover:bg-rose-100 text-[#DC2626] border border-rose-200 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 dark:text-rose-400 dark:border-transparent'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-400 dark:border-transparent'
                          }`}
                        >
                          {s.status === 'ACTIVE' ? <XCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL: ADD STUDENT */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> Add New Student
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-[#DC2626] dark:text-rose-300 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateStudent} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.full_name}
                    onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Institutional Email *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="e.g. rahul@college.edu"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Roll / Registration Number</label>
                  <input
                    type="text"
                    value={formData.roll_number}
                    onChange={(e) => setFormData({ ...formData, roll_number: e.target.value })}
                    placeholder="e.g. 2024CS101"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department</label>
                  <select
                    value={formData.department_id}
                    onChange={(e) => setFormData({ ...formData, department_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Select Department</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Academic Batch</label>
                  <select
                    value={formData.batch_id}
                    onChange={(e) => setFormData({ ...formData, batch_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Select Batch</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.academic_year})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Section</label>
                  <input
                    type="text"
                    value={formData.section}
                    onChange={(e) => setFormData({ ...formData, section: e.target.value })}
                    placeholder="e.g. A, B, Alpha"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Temporary Password (Optional)</label>
                <input
                  type="text"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  placeholder="Leave empty to auto-generate"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5] font-mono placeholder-[#718096] dark:placeholder-slate-500"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#F5F7FC] hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Enroll Student</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT STUDENT */}
      {showEditModal && editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Edit Student Assignment
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-[#DC2626] dark:text-rose-300 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleUpdateStudent} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editingStudent.full_name || ''}
                  onChange={(e) => setEditingStudent({ ...editingStudent, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Roll / Registration Number</label>
                <input
                  type="text"
                  value={editingStudent.roll_number || ''}
                  onChange={(e) => setEditingStudent({ ...editingStudent, roll_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department</label>
                  <select
                    value={editingStudent.department_id || ''}
                    onChange={(e) => setEditingStudent({ ...editingStudent, department_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">No Department</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Academic Batch</label>
                  <select
                    value={editingStudent.batch_id || ''}
                    onChange={(e) => setEditingStudent({ ...editingStudent, batch_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">No Batch</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.academic_year})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Section</label>
                <input
                  type="text"
                  value={editingStudent.section || 'A'}
                  onChange={(e) => setEditingStudent({ ...editingStudent, section: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#F5F7FC] hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: STUDENT PERFORMANCE REPORT */}
      {showReportModal && reportingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-3xl shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start border-b border-[#DCE2EF] dark:border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-black text-[#172033] dark:text-white">{reportingStudent.full_name}</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/20 dark:text-indigo-300">
                    Roll: {reportingStudent.roll_number || 'N/A'}
                  </span>
                </div>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">{reportingStudent.email}</p>
                <div className="flex gap-2 mt-2">
                  <span className="px-2 py-0.5 rounded bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[11px] font-semibold text-[#172033] dark:text-slate-300">
                    {reportingStudent.department_name || 'No Dept'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[11px] font-semibold text-[#172033] dark:text-slate-300">
                    {reportingStudent.batch_name || 'No Batch'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[11px] font-semibold text-[#172033] dark:text-slate-300">
                    Sec {reportingStudent.section || 'A'}
                  </span>
                </div>
              </div>
              <button onClick={() => setShowReportModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportLoading ? (
              <div className="flex flex-col items-center justify-center py-16 space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-[#5145E5] dark:text-indigo-400" />
                <p className="text-xs text-[#536179] dark:text-slate-400">Loading student analytics dossier...</p>
              </div>
            ) : studentReportData ? (
              <div className="space-y-5">
                {/* 1. Mock Interviews Section */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <MessageSquare className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Mock Interview History ({studentReportData.interviews?.length || 0})
                  </h4>
                  {studentReportData.interviews?.length > 0 ? (
                    <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-[#F5F7FC] dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden">
                      {studentReportData.interviews.map(i => (
                        <div key={i.id} className="p-3 flex items-center justify-between text-xs hover:bg-[#EDE9FE]/20 dark:hover:bg-white/[0.02]">
                          <div>
                            <p className="font-bold text-[#172033] dark:text-white">{i.category || 'General'} Interview</p>
                            <p className="text-[11px] text-[#536179] dark:text-slate-400">{i.role || 'Software Engineer'} • {new Date(i.created_at).toLocaleDateString()}</p>
                          </div>
                          <div className="text-right">
                            <span className={`font-bold px-2 py-0.5 rounded text-xs ${
                              i.overall_score >= 7.5 ? 'bg-emerald-50 border border-emerald-200 text-[#059669] dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-amber-50 border border-amber-200 text-amber-700 dark:bg-yellow-500/20 dark:text-yellow-300'
                            }`}>
                              {i.overall_score !== null ? `${i.overall_score}/10` : 'In Progress'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#718096] dark:text-slate-500 italic p-3">No mock interviews completed yet.</p>
                  )}
                </div>

                {/* 2. Aptitude Quizzes Section */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <BrainCircuit className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Aptitude Quizzes ({studentReportData.aptitude?.length || 0})
                  </h4>
                  {studentReportData.aptitude?.length > 0 ? (
                    <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-[#F5F7FC] dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden">
                      {studentReportData.aptitude.map(a => (
                        <div key={a.id} className="p-3 flex items-center justify-between text-xs hover:bg-[#EDE9FE]/20 dark:hover:bg-white/[0.02]">
                          <div>
                            <p className="font-bold text-[#172033] dark:text-white">{a.category}</p>
                            <p className="text-[11px] text-[#536179] dark:text-slate-400">{a.correct_answers || 0} / {a.total_questions || 0} Correct • {new Date(a.created_at).toLocaleDateString()}</p>
                          </div>
                          <span className="font-bold text-purple-700 dark:text-purple-400">{Math.round(a.score || 0)}% Score</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#718096] dark:text-slate-500 italic p-3">No aptitude tests taken yet.</p>
                  )}
                </div>

                {/* 3. Placement Applications */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Briefcase className="w-4 h-4 text-[#059669] dark:text-emerald-400" /> Campus Placement Applications ({studentReportData.applications?.length || 0})
                  </h4>
                  {studentReportData.applications?.length > 0 ? (
                    <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-[#F5F7FC] dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden">
                      {studentReportData.applications.map(app => (
                        <div key={app.id} className="p-3 flex items-center justify-between text-xs hover:bg-[#EDE9FE]/20 dark:hover:bg-white/[0.02]">
                          <div>
                            <p className="font-bold text-[#172033] dark:text-white">{app.job_title}</p>
                            <p className="text-[11px] text-[#536179] dark:text-slate-400">{app.company_name} • {app.location}</p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            app.status === 'OFFERED' ? 'bg-emerald-50 border border-emerald-200 text-[#059669] dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30' :
                            app.status === 'SHORTLISTED' ? 'bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30' :
                            'bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/20 dark:text-indigo-300'
                          }`}>
                            {app.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#718096] dark:text-slate-500 italic p-3">No placement drive applications submitted yet.</p>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD */}
      {showResetModal && resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> Reset Student Password
              </h3>
              <button onClick={() => { setShowResetModal(false); setResetResult(null); }} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
              <p className="text-xs text-[#536179] dark:text-slate-400">Student Account:</p>
              <p className="font-bold text-sm text-[#172033] dark:text-white">{resetTarget.full_name}</p>
              <p className="text-xs text-[#5145E5] dark:text-indigo-400 font-semibold">{resetTarget.email}</p>
            </div>

            {resetResult ? (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 space-y-3 text-center">
                <CheckCircle className="w-8 h-8 text-[#059669] dark:text-emerald-400 mx-auto" />
                <p className="font-bold text-sm text-[#059669] dark:text-emerald-200">New Temporary Password Generated</p>
                <div className="p-2.5 rounded-xl bg-white dark:bg-black/50 font-mono text-base font-black tracking-wider text-[#059669] dark:text-emerald-300 select-all border border-emerald-200 dark:border-emerald-500/30">
                  {resetResult.temporary_password}
                </div>
                <p className="text-[11px] text-[#536179] dark:text-slate-400">Notification email dispatched to {resetTarget.email}</p>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(`Email: ${resetTarget.email}\nTemp Password: ${resetResult.temporary_password}`);
                    alert('Copied to clipboard!');
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Credentials</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Custom Temporary Password (Optional)</label>
                  <input
                    type="text"
                    value={customTempPassword}
                    onChange={(e) => setCustomTempPassword(e.target.value)}
                    placeholder="Leave blank to auto-generate"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5] font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    className="px-4 py-2 rounded-xl bg-[#F5F7FC] hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300 border border-[#DCE2EF] dark:border-transparent"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteReset}
                    disabled={resetLoading}
                    className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {resetLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span>Confirm Reset</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
