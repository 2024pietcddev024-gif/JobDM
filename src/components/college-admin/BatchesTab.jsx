import React, { useState, useEffect } from 'react';
import { 
  Calendar, Plus, Search, Edit2, Trash2, Users, 
  GraduationCap, Loader2, X, CheckCircle, BookOpen, 
  Star, Code2, BarChart2, Briefcase
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function BatchesTab({ departments = [], faculty = [], onRefreshData }) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);
  const [showStudentsModal, setShowStudentsModal] = useState(false);
  const [showTutorsModal, setShowTutorsModal] = useState(false);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [activeBatch, setActiveBatch] = useState(null);

  // Sub-modal states
  const [batchStudents, setBatchStudents] = useState([]);
  const [batchTutors, setBatchTutors] = useState([]);
  const [batchAnalytics, setBatchAnalytics] = useState(null);
  const [subLoading, setSubLoading] = useState(false);

  // Form states
  const [formData, setFormData] = useState({
    name: '',
    academic_year: '2026-2027',
    department_id: '',
    section: 'A',
    status: 'ACTIVE'
  });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Assign Student / Tutor inputs
  const [newStudentId, setNewStudentId] = useState('');
  const [newStudentSection, setNewStudentSection] = useState('A');
  const [newTutorId, setNewTutorId] = useState('');
  const [newTutorSubject, setNewTutorSubject] = useState('');

  const loadBatches = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCollegeAdminApi('/batches');
      setBatches(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load batches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const filteredBatches = batches.filter(b => {
    const matchSearch = !search || 
      (b.name && b.name.toLowerCase().includes(search.toLowerCase())) ||
      (b.academic_year && b.academic_year.toLowerCase().includes(search.toLowerCase())) ||
      (b.department_name && b.department_name.toLowerCase().includes(search.toLowerCase()));

    const matchDept = !selectedDept || b.department_id === selectedDept;
    return matchSearch && matchDept;
  });

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/batches', 'POST', formData);
      setShowAddModal(false);
      setFormData({ name: '', academic_year: '2026-2027', department_id: '', section: 'A', status: 'ACTIVE' });
      loadBatches();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to create batch');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateBatch = async (e) => {
    e.preventDefault();
    if (!editingBatch) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/batches/${editingBatch.id}`, 'PATCH', {
        name: editingBatch.name,
        academic_year: editingBatch.academic_year,
        department_id: editingBatch.department_id,
        section: editingBatch.section || 'A',
        status: editingBatch.status
      });
      setShowEditModal(false);
      setEditingBatch(null);
      loadBatches();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to update batch');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteBatch = async (batch) => {
    if (!window.confirm(`Delete batch ${batch.name} (${batch.academic_year})? All enrollments will be cleared.`)) return;
    try {
      await fetchCollegeAdminApi(`/batches/${batch.id}`, 'DELETE');
      loadBatches();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Failed to delete batch');
    }
  };

  // Manage Batch Students
  const openStudentsModal = async (batch) => {
    setActiveBatch(batch);
    setShowStudentsModal(true);
    try {
      setSubLoading(true);
      const data = await fetchCollegeAdminApi(`/batches/${batch.id}/students`);
      setBatchStudents(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSubLoading(false);
    }
  };

  const handleRemoveStudent = async (studentUserId) => {
    if (!activeBatch) return;
    try {
      await fetchCollegeAdminApi(`/batches/${activeBatch.id}/students/${studentUserId}`, 'DELETE');
      setBatchStudents(batchStudents.filter(s => s.student_user_id !== studentUserId));
      loadBatches();
    } catch (err) {
      alert(err.message || 'Failed to remove student');
    }
  };

  // Manage Batch Tutors
  const openTutorsModal = async (batch) => {
    setActiveBatch(batch);
    setShowTutorsModal(true);
    setNewTutorId('');
    setNewTutorSubject('');
    try {
      setSubLoading(true);
      const data = await fetchCollegeAdminApi(`/batches/${batch.id}/tutors`);
      setBatchTutors(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setSubLoading(false);
    }
  };

  const handleAssignTutor = async (e) => {
    e.preventDefault();
    if (!activeBatch || !newTutorId) return;
    try {
      setFormSubmitting(true);
      await fetchCollegeAdminApi(`/batches/${activeBatch.id}/tutors`, 'POST', {
        tutorUserId: newTutorId,
        subject: newTutorSubject || 'Faculty Mentor'
      });
      const data = await fetchCollegeAdminApi(`/batches/${activeBatch.id}/tutors`);
      setBatchTutors(data || []);
      setNewTutorId('');
      setNewTutorSubject('');
      loadBatches();
    } catch (err) {
      alert(err.message || 'Failed to assign faculty member');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRemoveTutor = async (tutorUserId) => {
    if (!activeBatch) return;
    try {
      await fetchCollegeAdminApi(`/batches/${activeBatch.id}/tutors/${tutorUserId}`, 'DELETE');
      setBatchTutors(batchTutors.filter(t => t.tutor_user_id !== tutorUserId));
      loadBatches();
    } catch (err) {
      alert(err.message || 'Failed to remove tutor');
    }
  };

  // View Batch Analytics
  const openAnalyticsModal = async (batch) => {
    setActiveBatch(batch);
    setShowAnalyticsModal(true);
    try {
      setSubLoading(true);
      const data = await fetchCollegeAdminApi(`/analytics/batches/${batch.id}`);
      setBatchAnalytics(data);
    } catch (err) {
      console.error(err);
    } finally {
      setSubLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <Calendar className="w-6 h-6 text-amber-500 dark:text-amber-400" /> Batch & Section Management
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Create academic cohorts, manage section divisions, assign mentors, and track cohort metrics
          </p>
        </div>

        <button
          onClick={() => { setShowAddModal(true); setFormError(''); }}
          className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Create Batch / Section</span>
        </button>
      </div>

      {/* Filter & Search */}
      <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-wrap gap-3 items-center justify-between">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search batches by name, year, or department..."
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

      {/* Batches Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-amber-400" />
          <p className="text-xs text-[#536179] dark:text-slate-400">Loading academic batches...</p>
        </div>
      ) : filteredBatches.length === 0 ? (
        <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 p-16 text-center space-y-3">
          <Calendar className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No academic batches found</p>
          <p className="text-xs text-[#536179] dark:text-slate-500 max-w-sm mx-auto">
            Create batches to organize students into graduating years, sections, and mentorship groups.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredBatches.map(b => (
            <div key={b.id} className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between space-y-4 hover:border-[#5145E5]/40 transition-all">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                        {b.academic_year}
                      </span>
                      <span className="font-bold text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[#536179] dark:text-slate-300">
                        Sec {b.section || 'A'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#172033] dark:text-white mt-2">{b.name}</h3>
                    <p className="text-xs text-[#5145E5] dark:text-indigo-400 font-medium mt-0.5">{b.department_name}</p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingBatch({ ...b });
                        setFormError('');
                        setShowEditModal(true);
                      }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-[#536179] dark:text-slate-300 transition-colors"
                      title="Edit Batch"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteBatch(b)}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                      title="Delete Batch"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4 text-center text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
                    <p className="text-[10px] font-medium text-[#536179] dark:text-slate-400">Enrolled Students</p>
                    <p className="text-base font-bold text-[#172033] dark:text-white mt-0.5">{b.students_count || 0}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
                    <p className="text-[10px] font-medium text-[#536179] dark:text-slate-400">Assigned Faculty</p>
                    <p className="text-base font-bold text-[#5145E5] dark:text-purple-300 mt-0.5">{b.tutors_count || 0}</p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openStudentsModal(b)}
                    className="py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#172033] dark:text-slate-200 border border-[#DCE2EF] dark:border-transparent flex items-center justify-center gap-1 transition-colors"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-[#5145E5] dark:text-indigo-400" />
                    <span>Students</span>
                  </button>
                  <button
                    onClick={() => openTutorsModal(b)}
                    className="py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#172033] dark:text-slate-200 border border-[#DCE2EF] dark:border-transparent flex items-center justify-center gap-1 transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    <span>Faculty</span>
                  </button>
                </div>

                <button
                  onClick={() => openAnalyticsModal(b)}
                  className="w-full py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border border-amber-200 dark:border-amber-500/20"
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span>Batch Analytics</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: CREATE BATCH */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-amber-500 dark:text-amber-400" /> Create Academic Batch
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateBatch} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Batch Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. CSE 2026 Cohort"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Academic Year *</label>
                  <input
                    type="text"
                    required
                    value={formData.academic_year}
                    onChange={(e) => setFormData({ ...formData, academic_year: e.target.value })}
                    placeholder="e.g. 2026-2027"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Section</label>
                  <input
                    type="text"
                    value={formData.section}
                    onChange={(e) => setFormData({ ...formData, section: e.target.value })}
                    placeholder="e.g. A, B, Alpha"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department *</label>
                <select
                  required
                  value={formData.department_id}
                  onChange={(e) => setFormData({ ...formData, department_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="">Select Department</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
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
                  <span>Create Batch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT BATCH */}
      {showEditModal && editingBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-amber-500 dark:text-amber-400" /> Edit Batch
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateBatch} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Batch Name</label>
                <input
                  type="text"
                  required
                  value={editingBatch.name}
                  onChange={(e) => setEditingBatch({ ...editingBatch, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Academic Year</label>
                  <input
                    type="text"
                    required
                    value={editingBatch.academic_year}
                    onChange={(e) => setEditingBatch({ ...editingBatch, academic_year: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Section</label>
                  <input
                    type="text"
                    value={editingBatch.section || 'A'}
                    onChange={(e) => setEditingBatch({ ...editingBatch, section: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department</label>
                <select
                  value={editingBatch.department_id}
                  onChange={(e) => setEditingBatch({ ...editingBatch, department_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[#DCE2EF] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {formSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MANAGE BATCH STUDENTS */}
      {showStudentsModal && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-xl shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> {activeBatch.name} Students
                </h3>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">Academic Year: {activeBatch.academic_year}</p>
              </div>
              <button onClick={() => setShowStudentsModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {subLoading ? (
              <div className="py-12 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-indigo-400" /></div>
            ) : batchStudents.length === 0 ? (
              <p className="text-xs text-[#536179] dark:text-slate-500 p-8 text-center bg-slate-50 dark:bg-white/[0.02] rounded-xl border border-[#DCE2EF] dark:border-white/5">
                No students enrolled in this batch yet. Assign students via Student Management or Bulk CSV Onboarding.
              </p>
            ) : (
              <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden">
                {batchStudents.map(s => (
                  <div key={s.enrollment_id} className="p-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-[#172033] dark:text-white">{s.full_name}</p>
                      <p className="text-[11px] text-[#536179] dark:text-slate-400">{s.email} {s.roll_number && `• Roll: ${s.roll_number}`}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/5 text-[10px] font-bold text-[#172033] dark:text-slate-300">
                        Sec {s.section || 'A'}
                      </span>
                      <button
                        onClick={() => handleRemoveStudent(s.student_user_id)}
                        className="p-1 rounded bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                        title="Remove from batch"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: MANAGE BATCH FACULTY */}
      {showTutorsModal && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" /> {activeBatch.name} Faculty Mentors
                </h3>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">Assigned teachers and course instructors</p>
              </div>
              <button onClick={() => setShowTutorsModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Assign Form */}
            <form onSubmit={handleAssignTutor} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 space-y-3">
              <p className="text-xs font-bold text-[#172033] dark:text-slate-300">Assign Teacher to Batch</p>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  required
                  value={newTutorId}
                  onChange={(e) => setNewTutorId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-purple-500"
                >
                  <option value="">Select Faculty *</option>
                  {faculty.map(f => (
                    <option key={f.user_id} value={f.user_id}>{f.full_name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newTutorSubject}
                  onChange={(e) => setNewTutorSubject(e.target.value)}
                  placeholder="Subject (e.g. Algorithms)"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-purple-500"
                />
              </div>
              <button
                type="submit"
                disabled={formSubmitting || !newTutorId}
                className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Assign Mentor</span>
              </button>
            </form>

            {/* List */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#536179] dark:text-slate-400 uppercase tracking-wider">Assigned Mentors</p>
              {subLoading ? (
                <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-purple-600 dark:text-purple-400" /></div>
              ) : batchTutors.length === 0 ? (
                <p className="text-xs text-[#536179] dark:text-slate-500 p-4 text-center bg-slate-50 dark:bg-white/[0.02] rounded-xl border border-[#DCE2EF] dark:border-white/5">
                  No faculty assigned to this batch yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {batchTutors.map(t => (
                    <div key={t.id} className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-[#172033] dark:text-white">{t.full_name}</p>
                        <p className="text-[11px] text-[#5145E5] dark:text-purple-300">{t.subject || 'Faculty Mentor'}</p>
                      </div>
                      <button
                        onClick={() => handleRemoveTutor(t.tutor_user_id)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                        title="Remove Mentor"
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

      {/* MODAL: BATCH ANALYTICS */}
      {showAnalyticsModal && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-2xl shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                  <BarChart2 className="w-5 h-5 text-amber-500 dark:text-amber-400" /> {activeBatch.name} Performance Dossier
                </h3>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">Cohort readiness and placement progression</p>
              </div>
              <button onClick={() => setShowAnalyticsModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {subLoading ? (
              <div className="py-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-amber-500 dark:text-amber-400" /></div>
            ) : batchAnalytics ? (
              <div className="space-y-4">
                {/* Metrics */}
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
                    <p className="text-[10px] font-medium text-[#536179] dark:text-slate-400 uppercase">Enrolled Students</p>
                    <p className="text-xl font-bold text-[#172033] dark:text-white mt-1">{batchAnalytics.students?.length || 0}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
                    <p className="text-[10px] font-medium text-[#536179] dark:text-slate-400 uppercase">Assigned Mentors</p>
                    <p className="text-xl font-bold text-purple-600 dark:text-purple-400 mt-1">{batchAnalytics.tutors?.length || 0}</p>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
                    <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 uppercase">Offers / Placed</p>
                    <p className="text-xl font-bold text-emerald-600 dark:text-emerald-300 mt-1">
                      {batchAnalytics.students?.filter(s => s.placement_status === 'OFFERED').length || 0}
                    </p>
                  </div>
                </div>

                {/* Students Roster with Readiness Scores */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider">Cohort Student Readiness</p>
                  <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden max-h-60 overflow-y-auto">
                    {batchAnalytics.students?.map(s => (
                      <div key={s.student_id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-bold text-[#172033] dark:text-white">{s.full_name}</p>
                          <p className="text-[11px] text-[#536179] dark:text-slate-400">Roll: {s.roll_number || 'N/A'} • Sec {s.section || 'A'}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[#5145E5] dark:text-cyan-400 font-bold">{s.coding_solved || 0} Solved</span>
                          <span className={`px-2 py-0.5 rounded font-bold ${
                            parseFloat(s.avg_score) >= 7.5 ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30' :
                            parseFloat(s.avg_score) >= 5.0 ? 'bg-yellow-50 dark:bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 border border-yellow-200 dark:border-yellow-500/30' :
                            'bg-slate-100 dark:bg-slate-800 text-[#536179] dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}>
                            {s.avg_score !== null ? `${s.avg_score}/10` : 'No Interviews'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
