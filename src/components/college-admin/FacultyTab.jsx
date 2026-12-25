import React, { useState, useEffect } from 'react';
import { 
  Users, Plus, Search, Filter, Edit2, CheckCircle, 
  XCircle, Loader2, BookOpen, Layers, Calendar, 
  Star, MessageSquare, Code2, AlertTriangle, X, Trash2
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function FacultyTab({ departments = [], batches = [] }) {
  const [faculty, setFaculty] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingFaculty, setEditingFaculty] = useState(null);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [activeFaculty, setActiveFaculty] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [assignmentLoading, setAssignmentLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    department_id: '',
    subject: '',
    password: ''
  });
  const [assignBatchId, setAssignBatchId] = useState('');
  const [assignSubject, setAssignSubject] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadFaculty = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCollegeAdminApi('/tutors');
      setFaculty(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load faculty members');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFaculty();
  }, []);

  const filteredFaculty = faculty.filter(f => {
    const matchSearch = !search || 
      (f.full_name && f.full_name.toLowerCase().includes(search.toLowerCase())) ||
      (f.email && f.email.toLowerCase().includes(search.toLowerCase())) ||
      (f.subjects && f.subjects.toLowerCase().includes(search.toLowerCase()));

    const matchDept = !selectedDept || f.department_id === selectedDept;
    return matchSearch && matchDept;
  });

  const handleCreateFaculty = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/tutors', 'POST', formData);
      setShowAddModal(false);
      setFormData({ full_name: '', email: '', department_id: '', subject: '', password: '' });
      loadFaculty();
    } catch (err) {
      setFormError(err.message || 'Failed to add teacher');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateFaculty = async (e) => {
    e.preventDefault();
    if (!editingFaculty) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/tutors/${editingFaculty.user_id}`, 'PATCH', {
        full_name: editingFaculty.full_name,
        department_id: editingFaculty.department_id || null,
        status: editingFaculty.status
      });
      setShowEditModal(false);
      setEditingFaculty(null);
      loadFaculty();
    } catch (err) {
      setFormError(err.message || 'Failed to update faculty profile');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleStatus = async (tutor) => {
    const newStatus = tutor.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (!window.confirm(`Are you sure you want to ${newStatus === 'INACTIVE' ? 'deactivate' : 'activate'} ${tutor.full_name}?`)) return;

    try {
      await fetchCollegeAdminApi(`/tutors/${tutor.user_id}/status`, 'PATCH', { status: newStatus });
      loadFaculty();
    } catch (err) {
      alert(err.message || 'Failed to update status');
    }
  };

  const openAssignmentsModal = async (tutor) => {
    setActiveFaculty(tutor);
    setShowAssignmentModal(true);
    setAssignBatchId('');
    setAssignSubject('');
    try {
      setAssignmentLoading(true);
      const data = await fetchCollegeAdminApi(`/tutors/${tutor.user_id}/assignments`);
      setAssignments(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setAssignmentLoading(false);
    }
  };

  const handleAddAssignment = async (e) => {
    e.preventDefault();
    if (!activeFaculty || !assignBatchId) return;
    try {
      setFormSubmitting(true);
      await fetchCollegeAdminApi(`/tutors/${activeFaculty.user_id}/assignments`, 'POST', {
        batch_id: assignBatchId,
        subject: assignSubject || 'General Subject'
      });
      const data = await fetchCollegeAdminApi(`/tutors/${activeFaculty.user_id}/assignments`);
      setAssignments(data || []);
      setAssignBatchId('');
      setAssignSubject('');
      loadFaculty();
    } catch (err) {
      alert(err.message || 'Failed to assign batch');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRemoveAssignment = async (batchId) => {
    if (!activeFaculty) return;
    if (!window.confirm('Remove teacher from this batch?')) return;
    try {
      await fetchCollegeAdminApi(`/tutors/${activeFaculty.user_id}/assignments/${batchId}`, 'DELETE');
      setAssignments(assignments.filter(a => a.batch_id !== batchId));
      loadFaculty();
    } catch (err) {
      alert(err.message || 'Failed to remove assignment');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-[#5145E5] dark:text-purple-400" /> Faculty & Teacher Management
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Manage teacher accounts, assign departments, subjects, and batch mentorship
          </p>
        </div>

        <button
          onClick={() => { setShowAddModal(true); setFormError(''); }}
          className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Faculty Member</span>
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-wrap gap-3 items-center justify-between shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search faculty by name, email, or subjects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
          />
        </div>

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
      </div>

      {/* Faculty Table */}
      <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-16 space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-purple-400" />
            <p className="text-xs text-[#536179] dark:text-slate-400 font-semibold">Loading faculty members...</p>
          </div>
        ) : filteredFaculty.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <Users className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No faculty members found</p>
            <p className="text-xs text-[#718096] dark:text-slate-500 max-w-sm mx-auto">
              Add teachers individually or assign them during institutional bulk onboarding.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-[#F5F7FC] dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Faculty Member</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Specialization / Subjects</th>
                  <th className="py-3 px-4 text-center">Assigned Batches</th>
                  <th className="py-3 px-4 text-center">Mentored Students</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                {filteredFaculty.map((f) => (
                  <tr key={f.user_id} className="hover:bg-[#F5F7FC] dark:hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-bold text-[#172033] dark:text-white text-sm">{f.full_name}</p>
                      <p className="text-[#536179] dark:text-slate-400 text-[11px]">{f.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#172033] dark:text-slate-200">{f.department_name || 'General Faculty'}</span>
                    </td>
                    <td className="py-3 px-4 text-[#536179] dark:text-slate-300 max-w-xs truncate font-medium">
                      {f.subjects || 'General Curriculum'}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => openAssignmentsModal(f)}
                        className="px-2.5 py-1 rounded-lg bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5145E5] font-bold border border-[#DDD6FE] dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/20"
                      >
                        {f.assigned_batches_count || 0} Batches
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-[#5145E5] dark:text-purple-300">
                      {f.assigned_students_count || 0}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        f.status === 'ACTIVE' 
                          ? 'bg-emerald-50 text-[#059669] border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20' 
                          : 'bg-rose-50 text-[#DC2626] border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20'
                      }`}>
                        {f.status === 'ACTIVE' ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        {f.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => openAssignmentsModal(f)}
                          title="Manage Batch & Subject Assignments"
                          className="p-1.5 rounded-lg bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5145E5] dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 dark:text-indigo-400 transition-colors"
                        >
                          <BookOpen className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => {
                            setEditingFaculty({ ...f });
                            setFormError('');
                            setShowEditModal(true);
                          }}
                          title="Edit Teacher Profile"
                          className="p-1.5 rounded-lg bg-[#F5F7FC] hover:bg-slate-200 text-[#536179] border border-[#DCE2EF] dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-transparent transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleToggleStatus(f)}
                          title={f.status === 'ACTIVE' ? 'Deactivate Teacher' : 'Activate Teacher'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            f.status === 'ACTIVE'
                              ? 'bg-rose-50 hover:bg-rose-100 text-[#DC2626] border border-rose-200 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 dark:text-rose-400 dark:border-transparent'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 dark:text-emerald-400 dark:border-transparent'
                          }`}
                        >
                          {f.status === 'ACTIVE' ? <XCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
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

      {/* MODAL: ADD FACULTY */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#5145E5] dark:text-purple-400" /> Create Teacher Account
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

            <form onSubmit={handleCreateFaculty} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={formData.full_name}
                  onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                  placeholder="e.g. Dr. Ramesh Kumar"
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
                  placeholder="e.g. ramesh@college.edu"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Primary Subject</label>
                  <input
                    type="text"
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    placeholder="e.g. Data Structures, AI"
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
                  <span>Create Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MANAGE ASSIGNMENTS */}
      {showAssignmentModal && activeFaculty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-xl shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Batch & Subject Assignments
                </h3>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">{activeFaculty.full_name} ({activeFaculty.email})</p>
              </div>
              <button onClick={() => setShowAssignmentModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Add New Assignment Form */}
            <form onSubmit={handleAddAssignment} className="p-3.5 rounded-2xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 space-y-3">
              <p className="text-xs font-bold text-[#172033] dark:text-slate-300">Assign to New Batch</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <select
                    required
                    value={assignBatchId}
                    onChange={(e) => setAssignBatchId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Select Batch *</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.academic_year})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <input
                    type="text"
                    value={assignSubject}
                    onChange={(e) => setAssignSubject(e.target.value)}
                    placeholder="Assigned Subject (e.g. DBMS)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={formSubmitting || !assignBatchId}
                className="w-full py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign to Batch</span>
              </button>
            </form>

            {/* Existing Assignments List */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#536179] dark:text-slate-400 uppercase tracking-wider">Active Batch Mentorships ({assignments.length})</p>
              {assignmentLoading ? (
                <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#5145E5] dark:text-indigo-400" /></div>
              ) : assignments.length === 0 ? (
                <p className="text-xs text-[#718096] dark:text-slate-500 p-4 text-center bg-[#F5F7FC] dark:bg-white/[0.02] rounded-xl border border-[#DCE2EF] dark:border-white/5">
                  No batches assigned yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {assignments.map(a => (
                    <div key={a.id} className="p-3 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-[#172033] dark:text-white">{a.batch_name} ({a.academic_year})</p>
                        <p className="text-[11px] text-[#5145E5] dark:text-indigo-400 font-semibold">Subject: {a.subject || 'General Mentor'}</p>
                      </div>
                      <button
                        onClick={() => handleRemoveAssignment(a.batch_id)}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-[#DC2626] dark:text-rose-400 transition-colors"
                        title="Remove Assignment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT FACULTY */}
      {showEditModal && editingFaculty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-[#5145E5] dark:text-purple-400" /> Edit Faculty Member
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateFaculty} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editingFaculty.full_name || ''}
                  onChange={(e) => setEditingFaculty({ ...editingFaculty, full_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department</label>
                <select
                  value={editingFaculty.department_id || ''}
                  onChange={(e) => setEditingFaculty({ ...editingFaculty, department_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="">No Department</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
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
    </div>
  );
}
