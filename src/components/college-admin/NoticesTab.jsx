import React, { useState, useEffect } from 'react';
import { 
  Bell, Plus, Search, Filter, Edit2, Trash2, 
  Calendar, Layers, CheckCircle, Loader2, X, AlertTriangle, 
  Briefcase, MessageSquare, AlertCircle, Clock
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function NoticesTab({ departments = [], batches = [], onRefreshData }) {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingNotice, setEditingNotice] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    title: '',
    content: '',
    category: 'GENERAL',
    target_type: 'ALL',
    target_department_id: '',
    target_batch_id: '',
    priority: 'NORMAL',
    expires_at: ''
  });
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadNotices = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCollegeAdminApi('/notices');
      setNotices(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load notices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotices();
  }, []);

  const filteredNotices = notices.filter(n => {
    const matchSearch = !search || 
      n.title?.toLowerCase().includes(search.toLowerCase()) ||
      n.content?.toLowerCase().includes(search.toLowerCase());

    const matchCat = categoryFilter === 'ALL' || n.category === categoryFilter;
    const matchPri = priorityFilter === 'ALL' || n.priority === priorityFilter;
    return matchSearch && matchCat && matchPri;
  });

  const handleCreateNotice = async (e) => {
    e.preventDefault();
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi('/notices', 'POST', {
        ...formData,
        target_department_id: formData.target_type === 'DEPARTMENT' ? formData.target_department_id : null,
        target_batch_id: formData.target_type === 'BATCH' ? formData.target_batch_id : null
      });
      setShowAddModal(false);
      setFormData({
        title: '', content: '', category: 'GENERAL', target_type: 'ALL',
        target_department_id: '', target_batch_id: '', priority: 'NORMAL', expires_at: ''
      });
      loadNotices();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to create notice');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleUpdateNotice = async (e) => {
    e.preventDefault();
    if (!editingNotice) return;
    try {
      setFormSubmitting(true);
      setFormError('');
      await fetchCollegeAdminApi(`/notices/${editingNotice.id}`, 'PATCH', {
        title: editingNotice.title,
        content: editingNotice.content,
        category: editingNotice.category,
        priority: editingNotice.priority,
        expires_at: editingNotice.expires_at || null
      });
      setShowEditModal(false);
      setEditingNotice(null);
      loadNotices();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      setFormError(err.message || 'Failed to update notice');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteNotice = async (notice) => {
    if (!window.confirm(`Delete notice: "${notice.title}"?`)) return;
    try {
      await fetchCollegeAdminApi(`/notices/${notice.id}`, 'DELETE');
      loadNotices();
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Failed to delete notice');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <Bell className="w-6 h-6 text-[#5145E5] dark:text-purple-400" /> Notices & Institutional Announcements
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Broadcast official notices, placement drive alerts, and interview schedules to cohorts
          </p>
        </div>

        <button
          onClick={() => { setShowAddModal(true); setFormError(''); }}
          className="px-4 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Post Announcement</span>
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-wrap gap-3 items-center justify-between">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search notices by title or content..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="ALL">All Categories</option>
            <option value="GENERAL">General</option>
            <option value="PLACEMENT">Placement</option>
            <option value="INTERVIEW">Interview</option>
            <option value="EXAM">Examination</option>
            <option value="URGENT">Urgent Alert</option>
          </select>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="NORMAL">Normal</option>
            <option value="LOW">Low</option>
          </select>
        </div>
      </div>

      {/* Notices Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-16 space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-purple-400" />
          <p className="text-xs text-[#536179] dark:text-slate-400">Loading notices...</p>
        </div>
      ) : filteredNotices.length === 0 ? (
        <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 p-16 text-center space-y-3">
          <Bell className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No notices posted</p>
          <p className="text-xs text-[#536179] dark:text-slate-500 max-w-sm mx-auto">
            Create notices to communicate placement drive updates, mock interview schedules, and deadlines to your campus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredNotices.map(notice => (
            <div key={notice.id} className="glass-card p-5 rounded-3xl border border-[#DCE2EF] dark:border-white/10 flex flex-col justify-between space-y-4 hover:border-[#5145E5]/40 transition-all">
              <div>
                <div className="flex justify-between items-start gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      notice.priority === 'URGENT' ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30' :
                      notice.priority === 'HIGH' ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30' :
                      'bg-indigo-50 dark:bg-indigo-500/20 text-[#5145E5] dark:text-indigo-300 border border-indigo-200 dark:border-transparent'
                    }`}>
                      {notice.priority}
                    </span>

                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/10 text-[#536179] dark:text-slate-300">
                      {notice.category}
                    </span>

                    <span className="text-[10px] font-semibold text-[#536179] dark:text-slate-400">
                      Target: <strong className="text-[#172033] dark:text-white">{notice.target_type === 'ALL' ? 'All Campus' : notice.target_department_name || notice.target_batch_name || notice.target_type}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => { setEditingNotice({ ...notice }); setFormError(''); setShowEditModal(true); }}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-[#536179] dark:text-slate-300 transition-colors"
                      title="Edit Notice"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteNotice(notice)}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors"
                      title="Delete Notice"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-[#172033] dark:text-white mt-3">{notice.title}</h3>
                <p className="text-xs text-[#536179] dark:text-slate-300 mt-2 leading-relaxed whitespace-pre-wrap">{notice.content}</p>
              </div>

              <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#536179] dark:text-slate-400">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="flex items-center gap-1 text-[#718096] dark:text-slate-400">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Posted {new Date(notice.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-[#5145E5] dark:text-indigo-300 font-bold">
                    {notice.status || 'PUBLISHED'} • {notice.recipient_count ?? 0} Recipients • {notice.read_count ?? 0} Read • {notice.unread_count ?? 0} Unread
                  </span>
                </div>
                <span className="font-semibold text-[#172033] dark:text-slate-300">By {notice.author_name || 'Admin'}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL: POST NOTICE */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#5145E5] dark:text-purple-400" /> Post New Announcement
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">{formError}</div>
            )}

            <form onSubmit={handleCreateNotice} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Notice Title *</label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. Google Placement Drive Pre-Placement Talk"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="GENERAL">General Notice</option>
                    <option value="PLACEMENT">Placement Drive</option>
                    <option value="INTERVIEW">Interview Schedule</option>
                    <option value="EXAM">Examination</option>
                    <option value="URGENT">Urgent Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Priority</label>
                  <select
                    value={formData.priority}
                    onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Target Audience</label>
                <select
                  value={formData.target_type}
                  onChange={(e) => setFormData({ ...formData, target_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                >
                  <option value="ALL">All Students & Teachers (Campus-Wide)</option>
                  <option value="ALL_STUDENTS">All College Students</option>
                  <option value="ALL_FACULTY">All Faculty / Teachers</option>
                  <option value="DEPARTMENT">Specific Department</option>
                  <option value="BATCH">Specific Academic Batch</option>
                </select>
              </div>

              {formData.target_type === 'DEPARTMENT' && (
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Select Target Department</label>
                  <select
                    required
                    value={formData.target_department_id}
                    onChange={(e) => setFormData({ ...formData, target_department_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Choose Department</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
                    ))}
                  </select>
                </div>
              )}

              {formData.target_type === 'BATCH' && (
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Select Target Batch</label>
                  <select
                    required
                    value={formData.target_batch_id}
                    onChange={(e) => setFormData({ ...formData, target_batch_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="">Choose Batch</option>
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>{b.name} ({b.academic_year})</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Notice Content *</label>
                <textarea
                  rows={4}
                  required
                  value={formData.content}
                  onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                  placeholder="Enter the full announcement text, instructions, and dates..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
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
                  <span>Publish Notice</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT NOTICE */}
      {showEditModal && editingNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-[#5145E5] dark:text-purple-400" /> Edit Notice
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateNotice} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={editingNotice.title}
                  onChange={(e) => setEditingNotice({ ...editingNotice, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Category</label>
                  <select
                    value={editingNotice.category}
                    onChange={(e) => setEditingNotice({ ...editingNotice, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="GENERAL">General Notice</option>
                    <option value="PLACEMENT">Placement Drive</option>
                    <option value="INTERVIEW">Interview Schedule</option>
                    <option value="EXAM">Examination</option>
                    <option value="URGENT">Urgent Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Priority</label>
                  <select
                    value={editingNotice.priority}
                    onChange={(e) => setEditingNotice({ ...editingNotice, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Content</label>
                <textarea
                  rows={4}
                  required
                  value={editingNotice.content}
                  onChange={(e) => setEditingNotice({ ...editingNotice, content: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
                />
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
    </div>
  );
}
