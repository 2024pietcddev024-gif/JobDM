import React, { useState, useEffect } from 'react';
import { 
  FileSpreadsheet, Upload, Download, RefreshCw, Key, 
  CheckCircle, AlertTriangle, XCircle, Search, Mail, 
  Copy, Send, Loader2, Check, FileText
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function BulkOnboardTab({ college, onRefreshData }) {
  const [mode, setMode] = useState('paste'); // 'paste' or 'upload' or 'directory'
  const [pastedText, setPastedText] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [forcePasswordChange, setForcePasswordChange] = useState(true);
  const [autoCreate, setAutoCreate] = useState(true);
  const [loading, setLoading] = useState(false);
  const [successReport, setSuccessReport] = useState(null);

  // Directory State
  const [directory, setDirectory] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Password reset modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [resetResult, setResetResult] = useState(null);

  // Load directory
  const loadDirectory = async () => {
    try {
      setDirectoryLoading(true);
      const data = await fetchCollegeAdminApi('/provisioned-directory');
      setDirectory(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setDirectoryLoading(false);
    }
  };

  useEffect(() => {
    if (mode === 'directory') {
      loadDirectory();
    }
  }, [mode]);

  // Parse CSV or Tabular text
  const parseRawText = (text) => {
    if (!text.trim()) {
      setParsedRows([]);
      return;
    }

    const lines = text.trim().split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length === 0) {
      setParsedRows([]);
      return;
    }

    const delimiter = lines[0].includes('\t') ? '\t' : ',';
    const firstTokens = lines[0].split(delimiter).map(t => t.trim().toLowerCase().replace(/['"]/g, ''));
    const isHeader = firstTokens.some(t => ['name', 'full_name', 'email', 'roll_number', 'roll', 'role'].includes(t));

    const startIndex = isHeader ? 1 : 0;
    const parsed = [];

    for (let i = startIndex; i < lines.length; i++) {
      const parts = lines[i].split(delimiter).map(p => p.trim().replace(/^["']|["']$/g, ''));
      if (parts.length < 2) continue;

      const name = parts[0] || '';
      const email = parts[1] || '';
      const role = (parts[2] || 'STUDENT').toUpperCase();
      const rollNumber = parts[3] || '';
      const department = parts[4] || '';
      const batch = parts[5] || '';
      const academicYear = parts[6] || '2026-2027';

      const isValidEmail = email.includes('@') && email.includes('.');
      const isValidRole = ['STUDENT', 'TUTOR', 'TEACHER', 'COLLEGE_ADMIN'].includes(role);

      parsed.push({
        name,
        email,
        role: role === 'TEACHER' ? 'TUTOR' : role,
        roll_number: rollNumber,
        department,
        batch,
        academic_year: academicYear,
        isValid: Boolean(name && isValidEmail),
        error: !name ? 'Missing name' : !isValidEmail ? 'Invalid email format' : null
      });
    }

    setParsedRows(parsed);
  };

  const handlePastedChange = (e) => {
    const text = e.target.value;
    setPastedText(text);
    parseRawText(text);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === 'string') {
        setPastedText(text);
        parseRawText(text);
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteProvision = async () => {
    if (parsedRows.length === 0) return;
    const validUsers = parsedRows.filter(r => r.isValid);
    if (validUsers.length === 0) {
      alert('No valid rows found to provision');
      return;
    }

    try {
      setLoading(true);
      setSuccessReport(null);
      const res = await fetchCollegeAdminApi('/bulk-provision', 'POST', {
        users: validUsers,
        forcePasswordChange,
        autoCreateDepartmentsAndBatches: autoCreate
      });
      setSuccessReport(res);
      setPastedText('');
      setParsedRows([]);
      if (onRefreshData) onRefreshData();
    } catch (err) {
      alert(err.message || 'Provisioning failed');
    } finally {
      setLoading(false);
    }
  };

  // Sample CSV Downloads
  const downloadSampleTemplate = (type = 'student') => {
    let csv = '';
    if (type === 'student') {
      csv = `Name,Email,Role,Roll Number,Department,Batch,Academic Year\nArjun Verma,arjun@${college?.official_email_domain || 'campus.edu'},STUDENT,2024CS101,Computer Science,Batch 2026,2026-2027\nPriya Patel,priya@${college?.official_email_domain || 'campus.edu'},STUDENT,2024CS102,Computer Science,Batch 2026,2026-2027\nKaran Rao,karan@${college?.official_email_domain || 'campus.edu'},STUDENT,2024EC101,Electronics,Batch 2026,2026-2027`;
    } else {
      csv = `Name,Email,Role,Roll Number,Department,Batch,Academic Year\nDr. Anand Iyer,anand@${college?.official_email_domain || 'campus.edu'},TUTOR,,Computer Science,Batch 2026,2026-2027\nProf. Sunita Pillai,sunita@${college?.official_email_domain || 'campus.edu'},TUTOR,,Information Technology,Batch 2026,2026-2027`;
    }

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sample_${type}_provisioning_template.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  // Export Directory to CSV
  const handleExportDirectoryCSV = () => {
    if (directory.length === 0) return;
    const headers = ['Full Name', 'Account Email', 'Role', 'Status', 'Roll Number', 'Department', 'Batch', 'Year', 'Must Reset Password', 'Enrolled At'];
    const rows = directory.map(d => [
      `"${d.full_name || ''}"`,
      `"${d.email || ''}"`,
      `"${d.system_role || ''}"`,
      `"${d.membership_status || ''}"`,
      `"${d.roll_number || ''}"`,
      `"${d.department_name || ''}"`,
      `"${d.batch_name || ''}"`,
      `"${d.academic_year || ''}"`,
      d.must_change_password ? 'YES' : 'NO',
      `"${d.created_at ? new Date(d.created_at).toLocaleDateString() : ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csvContent);
    link.download = `campus_credentials_directory_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  const handleResetUserPassword = async () => {
    if (!resetTargetUser) return;
    try {
      setLoading(true);
      const res = await fetchCollegeAdminApi(`/users/${resetTargetUser.user_id}/reset-password`, 'POST', {
        temporary_password: tempPasswordInput || undefined
      });
      setResetResult(res);
      loadDirectory();
    } catch (err) {
      alert(err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-emerald-600 dark:text-emerald-400" /> Institutional Bulk Onboarding
          </h2>
          <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
            Provision whole classes of students and faculty members with automatic department and batch enrollment
          </p>
        </div>

        {/* Sub-mode switcher */}
        <div className="flex rounded-xl bg-slate-100 dark:bg-white/5 p-1 border border-[#DCE2EF] dark:border-white/10">
          <button
            onClick={() => setMode('paste')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'paste' ? 'bg-[#059669] text-white shadow' : 'text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Tabular Paste / Upload
          </button>
          <button
            onClick={() => setMode('directory')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'directory' ? 'bg-[#059669] text-white shadow' : 'text-[#536179] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Provisioned Directory
          </button>
        </div>
      </div>

      {mode === 'paste' ? (
        <div className="space-y-6">
          {/* Instructions and Download Templates Card */}
          <div className="glass-card p-5 rounded-2xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <p className="text-sm font-bold text-[#172033] dark:text-white">Upload or Paste Roster Columns</p>
                <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
                  Format: <span className="font-mono text-emerald-700 dark:text-emerald-300">Name, Email, Role, Roll Number, Department, Batch, Academic Year</span>
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => downloadSampleTemplate('student')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-300 flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#5145E5] dark:text-indigo-400" />
                  <span>Student Template</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadSampleTemplate('faculty')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-300 flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  <span>Faculty Template</span>
                </button>
              </div>
            </div>

            {/* Drag & Drop or File Input */}
            <div className="p-4 rounded-xl border-2 border-dashed border-[#DCE2EF] dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.02] hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors flex flex-col items-center justify-center text-center space-y-2">
              <Upload className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="text-xs font-bold text-[#172033] dark:text-white">Choose a CSV file or drag and drop</p>
                <p className="text-[11px] text-[#536179] dark:text-slate-500">Supports standard CSV exports from Excel, Google Sheets, or ERP</p>
              </div>
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleFileUpload}
                className="text-xs text-[#536179] dark:text-slate-400 file:mr-2 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-50 dark:file:bg-emerald-600/30 file:text-emerald-700 dark:file:text-emerald-300 hover:file:bg-emerald-100 dark:hover:file:bg-emerald-600/50 cursor-pointer"
              />
            </div>

            {/* Paste Area */}
            <div>
              <label className="block text-xs font-bold text-[#536179] dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Or Paste Directly from Spreadsheet (Excel / TSV / CSV):
              </label>
              <textarea
                rows={5}
                value={pastedText}
                onChange={handlePastedChange}
                placeholder="Rohan Sharma	rohan@campus.edu	STUDENT	2024CS01	Computer Science	Batch 2026	2026-2027&#10;Pooja Patel	pooja@campus.edu	STUDENT	2024CS02	Computer Science	Batch 2026	2026-2027"
                className="w-full p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-[#DCE2EF] dark:border-white/10 font-mono text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-600 outline-none focus:border-[#5145E5]"
              />
            </div>

            {/* Options */}
            <div className="flex flex-wrap gap-6 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#172033] dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={forcePasswordChange}
                  onChange={(e) => setForcePasswordChange(e.target.checked)}
                  className="rounded bg-white dark:bg-slate-900 border-[#DCE2EF] dark:border-white/20 text-[#059669] focus:ring-0"
                />
                <span>Force password change on first student login</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-semibold text-[#172033] dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreate}
                  onChange={(e) => setAutoCreate(e.target.checked)}
                  className="rounded bg-white dark:bg-slate-900 border-[#DCE2EF] dark:border-white/20 text-[#059669] focus:ring-0"
                />
                <span>Auto-create missing departments and academic batches</span>
              </label>
            </div>
          </div>

          {/* Live Validation Preview Table */}
          {parsedRows.length > 0 && (
            <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden space-y-3 p-4">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-sm font-bold text-[#172033] dark:text-white">Pre-Flight Validation Preview</h3>
                  <p className="text-xs text-[#536179] dark:text-slate-400">
                    Found {parsedRows.length} rows ({parsedRows.filter(r => r.isValid).length} ready, {parsedRows.filter(r => !r.isValid).length} errors)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExecuteProvision}
                  disabled={loading || parsedRows.filter(r => r.isValid).length === 0}
                  className="px-5 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-xs font-bold text-white shadow-lg shadow-[#059669]/20 flex items-center gap-1.5 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                  <span>Provision {parsedRows.filter(r => r.isValid).length} Accounts</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold text-[11px]">
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">Roll No</th>
                      <th className="py-2.5 px-3">Dept</th>
                      <th className="py-2.5 px-3">Batch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                    {parsedRows.map((r, i) => (
                      <tr key={i} className={`hover:bg-slate-50 dark:hover:bg-white/[0.02] ${!r.isValid ? 'bg-rose-50 dark:bg-rose-500/5' : ''}`}>
                        <td className="py-2 px-3">
                          {r.isValid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                              <CheckCircle className="w-3 h-3" /> Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold text-[10px]" title={r.error}>
                              <XCircle className="w-3 h-3" /> {r.error}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#172033] dark:text-white">{r.name}</td>
                        <td className="py-2 px-3 font-mono text-[#536179] dark:text-slate-300">{r.email}</td>
                        <td className="py-2 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.role === 'TUTOR' ? 'bg-purple-50 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300' : 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                          }`}>
                            {r.role}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-[#536179] dark:text-slate-400">{r.roll_number || '—'}</td>
                        <td className="py-2 px-3 text-[#536179] dark:text-slate-300">{r.department || '—'}</td>
                        <td className="py-2 px-3 text-[#536179] dark:text-slate-300">{r.batch || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Success Report Card */}
          {successReport && (
            <div className="p-6 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200 space-y-4">
              <div className="flex items-center gap-3">
                <CheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h3 className="text-base font-bold text-[#172033] dark:text-white">Bulk Provisioning Completed Successfully!</h3>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300/80">
                    {successReport.summary?.successfulCount || 0} accounts activated • {successReport.summary?.failedCount || 0} failed / skipped
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-2xl bg-white dark:bg-black/40 border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
                  <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Total Submitted</p>
                  <p className="text-xl font-black text-[#172033] dark:text-white mt-0.5">{successReport.summary?.totalSubmitted || 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-black/40 border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
                  <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Provisioned</p>
                  <p className="text-xl font-black text-emerald-600 dark:text-emerald-300 mt-0.5">{successReport.summary?.successfulCount || 0}</p>
                </div>
                <div className="p-3 rounded-2xl bg-white dark:bg-black/40 border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
                  <p className="text-[10px] uppercase font-bold text-[#536179] dark:text-emerald-400">Skipped / Exists</p>
                  <p className="text-xl font-black text-[#172033] dark:text-slate-300 mt-0.5">{successReport.summary?.failedCount || 0}</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setMode('directory')}
                  className="px-4 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-xs font-bold text-white shadow"
                >
                  View in Directory & Export Credentials
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* PROVISIONED DIRECTORY SUB-VIEW */
        <div className="space-y-4">
          <div className="glass-card p-4 rounded-2xl border border-[#DCE2EF] dark:border-white/10 flex flex-wrap gap-3 items-center justify-between">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search provisioned members by name, email, roll number..."
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-slate-300 outline-none focus:border-[#5145E5]"
              >
                <option value="ALL">All Roles</option>
                <option value="STUDENT">Students</option>
                <option value="TUTOR">Faculty</option>
              </select>

              <button
                onClick={handleExportDirectoryCSV}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 border border-[#DCE2EF] dark:border-white/10 text-xs font-bold text-[#172033] dark:text-slate-200 flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="glass-card rounded-2xl border border-[#DCE2EF] dark:border-white/10 overflow-hidden">
            {directoryLoading ? (
              <div className="flex flex-col items-center justify-center p-16 space-y-3">
                <Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-emerald-400" />
                <p className="text-xs text-[#536179] dark:text-slate-400">Loading campus directory...</p>
              </div>
            ) : directory.length === 0 ? (
              <div className="p-16 text-center space-y-3">
                <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-[#172033] dark:text-slate-300">No provisioned members yet</p>
                <p className="text-xs text-[#536179] dark:text-slate-500">Use Tabular Paste or CSV Upload to onboard institutional users.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4">Member</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Roll Number</th>
                      <th className="py-3 px-4">Department & Batch</th>
                      <th className="py-3 px-4">First-Login Setup</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                    {directory
                      .filter(d => {
                        const matchSearch = !directorySearch ||
                          d.full_name?.toLowerCase().includes(directorySearch.toLowerCase()) ||
                          d.email?.toLowerCase().includes(directorySearch.toLowerCase()) ||
                          d.roll_number?.toLowerCase().includes(directorySearch.toLowerCase());
                        const matchRole = roleFilter === 'ALL' || d.system_role === roleFilter;
                        return matchSearch && matchRole;
                      })
                      .map((d) => (
                        <tr key={d.campus_user_id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-[#172033] dark:text-white text-sm">{d.full_name}</p>
                            <p className="text-[#536179] dark:text-slate-400 text-[11px]">{d.email}</p>
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              d.system_role === 'TUTOR' ? 'bg-purple-50 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300' : 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                            }`}>
                              {d.system_role}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-[#5145E5] dark:text-indigo-300">
                            {d.roll_number || '—'}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#172033] dark:text-slate-200">{d.department_name || 'No Dept'}</p>
                            <p className="text-[#536179] dark:text-slate-500 text-[11px]">{d.batch_name || 'No Batch'}</p>
                          </td>
                          <td className="py-3 px-4">
                            {d.must_change_password ? (
                              <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-400 text-[10px] font-bold border border-amber-200 dark:border-transparent">
                                Must Set Password
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-400 text-[10px] font-bold border border-emerald-200 dark:border-transparent">
                                Active & Verified
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => {
                                setResetTargetUser(d);
                                setTempPasswordInput('');
                                setResetResult(null);
                                setShowResetModal(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-400 font-bold text-xs flex items-center gap-1.5 ml-auto border border-amber-200 dark:border-transparent transition-colors"
                            >
                              <Key className="w-3.5 h-3.5" />
                              <span>Reset Password</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {showResetModal && resetTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-[#0f172a] border border-[#DCE2EF] dark:border-white/10 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#DCE2EF] dark:border-white/10 pb-3">
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-[#5145E5] dark:text-indigo-400" /> Reset Temporary Password
              </h3>
              <button onClick={() => { setShowResetModal(false); setResetResult(null); }} className="text-[#718096] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white">
                ✕
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#DCE2EF] dark:border-white/5">
              <p className="text-xs text-[#536179] dark:text-slate-400">Target Member:</p>
              <p className="font-bold text-sm text-[#172033] dark:text-white">{resetTargetUser.full_name}</p>
              <p className="text-xs text-[#5145E5] dark:text-indigo-400">{resetTargetUser.email}</p>
            </div>

            {resetResult ? (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-center space-y-3">
                <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <p className="font-bold text-sm text-[#172033] dark:text-white">Temporary Password Generated & Dispatched!</p>
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-black/50 font-mono text-base font-black tracking-wider text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 select-all">
                  {resetResult.temporary_password}
                </div>
                <p className="text-[11px] text-[#536179] dark:text-slate-400">
                  Notification email dispatched to {resetTargetUser.email}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`Email: ${resetTargetUser.email}\nTemporary Password: ${resetResult.temporary_password}`);
                    alert('Credentials copied to clipboard!');
                  }}
                  className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-[#172033] dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors border border-[#DCE2EF] dark:border-transparent"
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
                    value={tempPasswordInput}
                    onChange={(e) => setTempPasswordInput(e.target.value)}
                    placeholder="Leave empty to auto-generate"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5] font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResetModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-semibold text-[#536179] dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResetUserPassword}
                    disabled={loading}
                    className="px-5 py-2 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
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
