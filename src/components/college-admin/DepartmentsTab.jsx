import React, { useState, useEffect } from 'react';
import { 
  Layers, Plus, Search, Edit2, Trash2, Users, 
  GraduationCap, Calendar, Loader2, X, CheckCircle, 
  Building2, ArrowUpRight
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function DepartmentsTab({ faculty = [], onRefreshData }) {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [activeDept, setActiveDept] = useState(null);
  const [deptMembers, setDeptMembers] = useState(null);
  const [membersLoading, setMembersLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({ name: '', code: '', head_user_id: '' });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadDepartments = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCollegeAdminApi('/departments');
      setDepartments(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load departments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDepartments();
  }, []);

  const filteredDepts = departments.filter(d => 
    !search || 
    (d.name && d.name.toLowerCase().includes(search.toLowerCase())) ||
    (d.code && d.code.toLowerCase().includes(search.toLowerCase())) ||
    (d.head_name && d.head_name.toLowerCase().includes(search.toLowerCase()))
  );

  const handleCreateDept = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/departments', 'POST', formData);
      setShowAddModal(false);
      setFormData({ name: '', code: '', head_user_id: '' });
      loadDepartments();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to create department');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateDept = async (e) => {
    e.preventDefault();
    if (!editingDept) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/departments/${editingDept.id}`, 'PATCH', {
        name: editingDept.name,
        code: editingDept.code,
        head_user_id: editingDept.head_user_id || null
      });
      setShowEditModal(false);
      setEditingDept(null);
      loadDepartments();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to update department');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteDept = async (dept) => {
    if (!window.confirm(`Are you sure you want to delete ${dept.name} (${dept.code})?`)) return;
    try {
      await fetchCollegeAdminApi(`/departments/${dept.id}`, 'DELETE');
      loadDepartments();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Failed to delete department');
    }
  };

  const handleViewMembers = async (dept) => {
    setActiveDept(dept);
    setShowMembersModal(true);
    try {
      setMembersLoading(true);
      const data = await fetchCollegeAdminApi(`/departments/${dept.id}/members`);
      setDeptMembers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setMembersLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <Layers className="w-6 h-6 text-[#5145E5] dark:text-cyan-400" /> Department Management
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Organize academic branches, designate Department Heads, and view rosters
          </p>
        </div>

        <button
          onClick={() => { setShowAddModal(true); setFormError(''); }}
          className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-md shadow-[#5145E5]/25 flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Department</span>
        </button>
      </div>

      {/* Search */}
      <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex items-center shadow-sm">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search departments by name, code or Head of Department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
          />
        </div>
      </div>

      {/* Department Cards Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-cyan-400" />
          <p className="text-xs text-[#536179] dark:text-slate-400 font-semibold">Loading departments...</p>
        </div>
      ) : filteredDepts.length === 0 ? (
        <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 p-16 text-center space-y-3 shadow-sm">
          <Layers className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No departments found</p>
          <p className="text-xs text-[#718096] dark:text-slate-500 max-w-sm mx-auto">
            Create departments to group academic batches, assign faculty, and organize curricula.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDepts.map(d => (
            <div key={d.id} className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between space-y-4 hover:border-[#5145E5]/40 dark:hover:border-white/20 transition-all shadow-sm">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-mono text-[11px] font-black px-2 py-0.5 rounded bg-cyan-50 border border-cyan-200 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30">
                      {d.code}
                    </span>
                    <h3 className="text-base font-bold text-[#172033] dark:text-white mt-2">{d.name}</h3>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setEditingDept({ ...d });
                        setFormError('');
                        setShowEditModal(true);
                      }}
                      className="p-1.5 rounded-lg bg-[#F5F7FC] hover:bg-slate-200 text-[#536179] border border-[#DCE2EF] dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-transparent transition-colors"
                      title="Edit Department"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteDept(d)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-[#DC2626] border border-rose-200 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 dark:text-rose-400 dark:border-transparent transition-colors"
                      title="Delete Department"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 p-2.5 rounded-xl bg-[#F5F7FC] dark:bg-white/[0.03] border border-[#DCE2EF] dark:border-white/5 space-y-1">
                  <p className="text-[10px] font-bold text-[#536179] dark:text-slate-500 uppercase tracking-wider">Department Head (HOD)</p>
                  <p className="text-xs font-semibold text-[#172033] dark:text-slate-200">
                    {d.head_name || <span className="text-[#718096] dark:text-slate-500 italic">Not Assigned</span>}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/5 space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-transparent">
                    <p className="text-[10px] text-[#536179] dark:text-slate-400 font-semibold">Batches</p>
                    <p className="font-bold text-[#172033] dark:text-white mt-0.5">{d.batches_count || 0}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-transparent">
                    <p className="text-[10px] text-[#536179] dark:text-slate-400 font-semibold">Students</p>
                    <p className="font-bold text-[#5145E5] dark:text-indigo-300 mt-0.5">{d.students_count || 0}</p>
                  </div>
                  <div className="p-2 rounded-xl bg-[#F5F7FC] dark:bg-white/5 border border-[#DCE2EF] dark:border-transparent">
                    <p className="text-[10px] text-[#536179] dark:text-slate-400 font-semibold">Faculty</p>
                    <p className="font-bold text-purple-700 dark:text-purple-300 mt-0.5">{d.tutors_count || 0}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleViewMembers(d)}
                  className="w-full py-2 rounded-xl bg-[#EDE9FE] hover:bg-[#DDD6FE] text-xs font-bold text-[#5145E5] dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 flex items-center justify-center gap-1.5 transition-colors border border-[#DDD6FE] dark:border-transparent"
                >
                  <Users className="w-3.5 h-3.5 text-[#5145E5] dark:text-cyan-400" />
                  <span>View Department Members</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: CREATE DEPARTMENT */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#5145E5] dark:text-cyan-400" /> Add New Department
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

            <form onSubmit={handleCreateDept} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Name *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Computer Science & Engineering"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Code *</label>
                <input
                  type="text"
                  required
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  placeholder="e.g. CSE, ECE, MECH"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white font-mono uppercase outline-none focus:border-[#5145E5] placeholder-[#718096] dark:placeholder-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Head (HOD)</label>
                <select
                  value={formData.head_user_id}
                  onChange={(e) => setFormData({ ...formData, head_user_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="">Select Faculty Head (Optional)</option>
                  {faculty.map(f => (
                    <option key={f.user_id} value={f.user_id}>{f.full_name} ({f.email})</option>
                  ))}
                </select>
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
                  <span>Create Department</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT DEPARTMENT */}
      {showEditModal && editingDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-[#5145E5] dark:text-cyan-400" /> Edit Department
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateDept} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Name</label>
                <input
                  type="text"
                  required
                  value={editingDept.name}
                  onChange={(e) => setEditingDept({ ...editingDept, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Code</label>
                <input
                  type="text"
                  required
                  value={editingDept.code}
                  onChange={(e) => setEditingDept({ ...editingDept, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white font-mono uppercase outline-none focus:border-[#5145E5]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Department Head (HOD)</label>
                <select
                  value={editingDept.head_user_id || ''}
                  onChange={(e) => setEditingDept({ ...editingDept, head_user_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="">No Department Head</option>
                  {faculty.map(f => (
                    <option key={f.user_id} value={f.user_id}>{f.full_name} ({f.email})</option>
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

      {/* MODAL: VIEW DEPARTMENT MEMBERS */}
      {showMembersModal && activeDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-2xl shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#5145E5] dark:text-cyan-400" /> {activeDept.name} Members
                </h3>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">Code: {activeDept.code}</p>
              </div>
              <button onClick={() => setShowMembersModal(false)} className="text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {membersLoading ? (
              <div className="py-12 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#5145E5] dark:text-cyan-400" /></div>
            ) : deptMembers ? (
              <div className="space-y-5">
                {/* Faculty List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Faculty Members ({deptMembers.faculty?.length || 0})
                  </h4>
                  {deptMembers.faculty?.length > 0 ? (
                    <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-[#F5F7FC] dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden">
                      {deptMembers.faculty.map(f => (
                        <div key={f.id} className="p-3 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-bold text-[#172033] dark:text-white">{f.full_name}</p>
                            <p className="text-[11px] text-[#536179] dark:text-slate-400">{f.email}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 dark:bg-purple-500/10 dark:text-purple-300 border border-purple-200 dark:border-purple-500/20">
                            Faculty
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#718096] dark:text-slate-500 italic p-3">No faculty assigned to this department yet.</p>
                  )}
                </div>

                {/* Students List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-[#172033] dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Enrolled Students ({deptMembers.students?.length || 0})
                  </h4>
                  {deptMembers.students?.length > 0 ? (
                    <div className="divide-y divide-[#DCE2EF] dark:divide-white/5 rounded-2xl bg-[#F5F7FC] dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 overflow-hidden max-h-56 overflow-y-auto">
                      {deptMembers.students.map(s => (
                        <div key={s.id} className="p-3 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-bold text-[#172033] dark:text-white">{s.full_name}</p>
                            <p className="text-[11px] text-[#536179] dark:text-slate-400">{s.email} {s.roll_number && `• Roll: ${s.roll_number}`}</p>
                          </div>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/10 dark:text-indigo-300 border border-[#DDD6FE] dark:border-indigo-500/20">
                            {s.batch_name || 'Enrolled'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#718096] dark:text-slate-500 italic p-3">No students enrolled in this department yet.</p>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
