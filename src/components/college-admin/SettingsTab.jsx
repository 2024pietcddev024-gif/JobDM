import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Building2, Key, CheckCircle, AlertTriangle, 
  Loader2, Save, Lock, Clock, History, UserCheck, 
  FileText, Globe, Mail, Phone, MapPin, Search
} from 'lucide-react';
import { fetchCollegeAdminApi } from './adminApi';

export default function SettingsTab({ college, onRefreshCollege }) {
  const [subTab, setSubTab] = useState('profile'); // 'profile', 'rbac', 'audit', 'logins', 'retention'
  const [loading, setLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState('');

  // Form State
  const [profileForm, setProfileForm] = useState({
    name: college?.name || '',
    official_email_domain: college?.official_email_domain || '',
    contact_email: college?.contact_email || '',
    contact_phone: college?.contact_phone || '',
    address: college?.address || '',
    website: college?.website || '',
    data_retention_days: college?.data_retention_days || 365,
    allow_student_self_registration: college?.allow_student_self_registration ?? true,
    require_email_verification: college?.require_email_verification ?? true
  });

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);

  // Login History
  const [loginHistory, setLoginHistory] = useState([]);
  const [loginLoading, setLoginLoading] = useState(false);

  useEffect(() => {
    if (college) {
      setProfileForm({
        name: college.name || '',
        official_email_domain: college.official_email_domain || '',
        contact_email: college.contact_email || '',
        contact_phone: college.contact_phone || '',
        address: college.address || '',
        website: college.website || '',
        data_retention_days: college.data_retention_days || 365,
        allow_student_self_registration: college.allow_student_self_registration ?? true,
        require_email_verification: college.require_email_verification ?? true
      });
    }
  }, [college]);

  const loadAuditLogs = async () => {
    try {
      setAuditLoading(true);
      const data = await fetchCollegeAdminApi('/audit-logs');
      setAuditLogs(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setAuditLoading(false);
    }
  };

  const loadLoginHistory = async () => {
    try {
      setLoginLoading(true);
      const data = await fetchCollegeAdminApi('/login-history');
      setLoginHistory(data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoginLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'audit') loadAuditLogs();
    if (subTab === 'logins') loadLoginHistory();
  }, [subTab]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      setSaveSuccess(false);
      await fetchCollegeAdminApi('/college', 'PATCH', profileForm);
      setSaveSuccess(true);
      if (onRefreshCollege) onRefreshCollege();
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      setError(err.message || 'Failed to update settings');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-black text-[#172033] dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-[#5145E5] dark:text-indigo-400" /> Institution Settings & Security Administration
        </h2>
        <p className="text-xs text-[#536179] dark:text-slate-400 mt-0.5">
          Configure campus profiles, institutional domain governance, role-based access, and audit trails
        </p>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex border-b border-[#DCE2EF] dark:border-white/10 gap-2">
        {[
          { id: 'profile', label: 'Institutional Profile & Domain', icon: Building2 },
          { id: 'rbac', label: 'Role-Based Permissions (RBAC)', icon: Lock },
          { id: 'audit', label: 'Audit Trail Logs', icon: History },
          { id: 'logins', label: 'Member Login History', icon: UserCheck },
          { id: 'retention', label: 'Privacy & Data Retention', icon: Clock }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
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

      {/* SUB-TAB 1: INSTITUTIONAL PROFILE */}
      {subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-5 max-w-3xl">
          {saveSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Institutional profile and security parameters updated successfully!</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-300 text-xs">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Institution Legal Name</label>
              <input
                type="text"
                required
                value={profileForm.name}
                onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Campus Code (Immutable)</label>
              <input
                type="text"
                disabled
                value={college?.code || 'CAMPUS'}
                className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-950 border border-[#DCE2EF] dark:border-white/5 text-xs font-mono text-[#536179] dark:text-slate-500 cursor-not-allowed uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Institutional Email Domain</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#536179] dark:text-slate-500">@</span>
                <input
                  type="text"
                  placeholder="e.g. mit.edu, college.ac.in"
                  value={profileForm.official_email_domain}
                  onChange={(e) => setProfileForm({ ...profileForm, official_email_domain: e.target.value })}
                  className="w-full pl-7 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white font-mono outline-none focus:border-[#5145E5]"
                />
              </div>
              <p className="text-[10px] text-[#536179] dark:text-slate-500 mt-1">Students registering with this domain automatically bind to this college</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Institutional Website</label>
              <input
                type="url"
                placeholder="https://..."
                value={profileForm.website}
                onChange={(e) => setProfileForm({ ...profileForm, website: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Placement Cell Contact Email</label>
              <input
                type="email"
                placeholder="placements@college.edu"
                value={profileForm.contact_email}
                onChange={(e) => setProfileForm({ ...profileForm, contact_email: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Contact Phone</label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={profileForm.contact_phone}
                onChange={(e) => setProfileForm({ ...profileForm, contact_phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">Campus Address</label>
            <textarea
              rows={2}
              value={profileForm.address}
              onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
              placeholder="Campus Road, City, State, PIN"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
            />
          </div>

          <div className="pt-3 border-t border-[#DCE2EF] dark:border-white/10 flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-[#5145E5] hover:bg-[#4338CA] text-xs font-bold text-white shadow-lg shadow-[#5145E5]/20 flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save Institutional Settings</span>
            </button>
          </div>
        </form>
      )}

      {/* SUB-TAB 2: ROLE-BASED ACCESS CONTROL (RBAC) */}
      {subTab === 'rbac' && (
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-5 max-w-4xl">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-purple-600 dark:text-purple-400" /> Multi-Tenant RBAC Permissions Matrix
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Enforced strictly at the database and API level for your institution</p>
          </div>

          <div className="overflow-x-auto border border-[#DCE2EF] dark:border-white/5 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Functional Capability</th>
                  <th className="py-3 px-4 text-center">College Admin</th>
                  <th className="py-3 px-4 text-center">Faculty (Tutor)</th>
                  <th className="py-3 px-4 text-center">Student</th>
                  <th className="py-3 px-4 text-center">Partner HR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                {[
                  { feature: 'View Institution Dashboard & KPIs', ca: true, t: false, s: false, hr: false },
                  { feature: 'Manage Departments & Head Assignment', ca: true, t: false, s: false, hr: false },
                  { feature: 'Create & Manage Academic Batches', ca: true, t: false, s: false, hr: false },
                  { feature: 'Bulk Provision Roster with Passwords', ca: true, t: false, s: false, hr: false },
                  { feature: 'Reset Student / Teacher Passwords', ca: true, t: false, s: false, hr: false },
                  { feature: 'Publish Placement Drives & Jobs', ca: true, t: false, s: false, hr: true },
                  { feature: 'View Assigned Batch Students & Practice', ca: true, t: true, s: false, hr: false },
                  { feature: 'Take AI Mock Interviews & Practice Code', ca: false, t: false, s: true, hr: false },
                  { feature: 'Apply to Campus Placement Drives', ca: false, t: false, s: true, hr: false },
                  { feature: 'View Audit Logs & System Settings', ca: true, t: false, s: false, hr: false }
                ].map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-semibold text-[#172033] dark:text-slate-200">{row.feature}</td>
                    <td className="py-2.5 px-4 text-center">{row.ca ? <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" /> : <span className="text-slate-400 dark:text-slate-600">—</span>}</td>
                    <td className="py-2.5 px-4 text-center">{row.t ? <CheckCircle className="w-4 h-4 text-purple-600 dark:text-purple-400 mx-auto" /> : <span className="text-slate-400 dark:text-slate-600">—</span>}</td>
                    <td className="py-2.5 px-4 text-center">{row.s ? <CheckCircle className="w-4 h-4 text-[#5145E5] dark:text-indigo-400 mx-auto" /> : <span className="text-slate-400 dark:text-slate-600">—</span>}</td>
                    <td className="py-2.5 px-4 text-center">{row.hr ? <CheckCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mx-auto" /> : <span className="text-slate-400 dark:text-slate-600">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: AUDIT TRAIL LOGS */}
      {subTab === 'audit' && (
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
                <History className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Administrative Audit Trail
              </h3>
              <p className="text-xs text-[#536179] dark:text-slate-400">Tamper-evident log of administrative actions in this college</p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#718096] dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search audit actions..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white placeholder-[#718096] dark:placeholder-slate-500 outline-none focus:border-[#5145E5]"
              />
            </div>
          </div>

          {auditLoading ? (
            <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-[#5145E5] dark:text-indigo-400" /></div>
          ) : auditLogs.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#536179] dark:text-slate-500">No audit events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto border border-[#DCE2EF] dark:border-white/5 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Timestamp</th>
                    <th className="py-2.5 px-3">Administrator</th>
                    <th className="py-2.5 px-3">Action</th>
                    <th className="py-2.5 px-3">Target Entity</th>
                    <th className="py-2.5 px-3">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                  {auditLogs
                    .filter(a => !auditSearch || a.action?.toLowerCase().includes(auditSearch.toLowerCase()) || a.actor_name?.toLowerCase().includes(auditSearch.toLowerCase()))
                    .map(log => (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#536179] dark:text-slate-400 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#172033] dark:text-white">
                          {log.actor_name} <span className="text-[#536179] dark:text-slate-500 text-[11px]">({log.actor_email})</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#5145E5] dark:text-indigo-300 font-bold">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-3 text-[#536179] dark:text-slate-300">
                          {log.target_entity} {log.target_id && `(${log.target_id.slice(0, 8)}...)`}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#718096] dark:text-slate-500 text-[11px]">
                          {log.ip_address || '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: LOGIN HISTORY */}
      {subTab === 'logins' && (
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-4">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Member Login History
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Recent authenticated sign-in events for institutional accounts</p>
          </div>

          {loginLoading ? (
            <div className="py-16 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-emerald-600 dark:text-emerald-400" /></div>
          ) : loginHistory.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#536179] dark:text-slate-500">No recent login events recorded.</div>
          ) : (
            <div className="overflow-x-auto border border-[#DCE2EF] dark:border-white/5 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE2EF] dark:border-white/10 bg-slate-50 dark:bg-white/5 text-[#536179] dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-3">Member</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Last Sign In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE2EF] dark:divide-white/5">
                  {loginHistory.map((l, i) => (
                    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-white/[0.03]">
                      <td className="py-2.5 px-3">
                        <p className="font-bold text-[#172033] dark:text-white">{l.full_name}</p>
                        <p className="text-[#536179] dark:text-slate-400 text-[11px]">{l.email}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          l.system_role === 'TUTOR' ? 'bg-purple-50 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300' : 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                        }`}>
                          {l.system_role}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#536179] dark:text-slate-300">{l.department_name || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-emerald-600 dark:text-emerald-400">
                        {new Date(l.last_sign_in_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: PRIVACY & DATA RETENTION */}
      {subTab === 'retention' && (
        <div className="glass-card p-6 rounded-3xl border border-[#DCE2EF] dark:border-white/10 space-y-5 max-w-2xl">
          <div>
            <h3 className="text-base font-bold text-[#172033] dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#5145E5] dark:text-indigo-400" /> Privacy & Data Retention Policy
            </h3>
            <p className="text-xs text-[#536179] dark:text-slate-400">Institutional compliance with data privacy regulations (DPDP / GDPR)</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#172033] dark:text-slate-300 mb-1">
                Data Retention Window (Days)
              </label>
              <input
                type="number"
                min="30"
                max="1825"
                value={profileForm.data_retention_days}
                onChange={(e) => setProfileForm({ ...profileForm, data_retention_days: parseInt(e.target.value, 10) })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-[#DCE2EF] dark:border-white/10 text-xs text-[#172033] dark:text-white outline-none focus:border-[#5145E5]"
              />
              <p className="text-[10px] text-[#536179] dark:text-slate-500 mt-1">Student interview audio, webcam session logs, and proctoring telemetry retention</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-[#DCE2EF] dark:border-white/5 space-y-2">
              <p className="text-xs font-bold text-[#172033] dark:text-white">Institutional Privacy Controls</p>
              <ul className="text-xs text-[#536179] dark:text-slate-400 space-y-1.5 list-disc pl-4">
                <li>Student personal interview scores are isolated and only accessible to assigned tutors and administrators.</li>
                <li>Hiring recruiters only receive access to candidate applications submitted explicitly by students to published drives.</li>
                <li>Audio recordings and webcam proctoring frames are purged automatically upon expiration of the data retention window.</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
