import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText, KeyRound, ShieldAlert, CheckCircle2, XCircle,
  Loader2, Plus, Copy, Check, RefreshCw, Ban, CreditCard
} from 'lucide-react';
import { API_URL } from '../../services/apiClient';

async function onboardingApi(path, method = 'GET', body = null) {
  const token = localStorage.getItem('interviewiq_token');
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== null && body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_URL}/onboarding${path}`, {
    method,
    headers,
    body: body !== null && body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const STATUS_BADGE = {
  PENDING: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  UNDER_REVIEW: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
  CHANGES_REQUESTED: 'bg-orange-500/10 text-orange-600 border-orange-500/20',
  APPROVED: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
  ACTIVE: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
  REJECTED: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
  SUSPENDED: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
  ACCEPTED: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
  EXPIRED: 'bg-slate-500/10 text-slate-600 border-slate-500/20',
  REVOKED: 'bg-rose-500/10 text-rose-600 border-rose-500/20',
  REPLACED: 'bg-slate-500/10 text-slate-500 border-slate-500/20'
};

export default function SuperAdminOnboardingPanels({ mode, colleges = [], onCollegesChanged }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [applications, setApplications] = useState([]);
  const [plans, setPlans] = useState([]);
  const [licenses, setLicenses] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Forms
  const [appForm, setAppForm] = useState({ college_name: '', official_email: '', contact_person: '', contact_number: '', affiliation: '' });
  const [licForm, setLicForm] = useState({ college_id: '', plan_code: 'BASIC', duration_days: 365 });
  const [invForm, setInvForm] = useState({ email: '', full_name: '', role: 'COLLEGE_ADMIN', college_id: '' });
  const [issuedToken, setIssuedToken] = useState(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (mode === 'applications') {
        const res = await onboardingApi('/applications');
        setApplications(res.applications || []);
      } else if (mode === 'licenses') {
        const [pRes, lRes] = await Promise.all([
          onboardingApi('/plans'),
          onboardingApi('/licenses')
        ]);
        setPlans(pRes.plans || []);
        setLicenses(lRes.licenses || []);
      } else if (mode === 'invitations') {
        const res = await onboardingApi('/invitations');
        setInvitations(res.invitations || []);
      } else if (mode === 'audit-logs') {
        const res = await onboardingApi('/audit-logs');
        setAuditLogs(res.logs || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmitApplication = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await onboardingApi('/applications', 'POST', appForm);
      setAppForm({ college_name: '', official_email: '', contact_person: '', contact_number: '', affiliation: '' });
      setNotice('College application submitted.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReviewApplication = async (id, status) => {
    setError('');
    setNotice('');
    try {
      await onboardingApi(`/applications/${id}/review`, 'PATCH', {
        status,
        review_notes: `Marked ${status} by Super Admin`
      });
      setNotice(`Application updated to ${status}.`);
      load();
      if (status === 'APPROVED' && onCollegesChanged) onCollegesChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleActivateLicense = async (e) => {
    e.preventDefault();
    if (!licForm.college_id) return setError('Please select a college.');
    setError('');
    setNotice('');
    try {
      await onboardingApi(`/colleges/${licForm.college_id}/activate-license`, 'POST', {
        plan_code: licForm.plan_code,
        duration_days: Number(licForm.duration_days || 365)
      });
      setNotice('License activated successfully.');
      load();
      if (onCollegesChanged) onCollegesChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateInvitation = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setIssuedToken(null);
    try {
      const res = await onboardingApi('/invitations', 'POST', invForm);
      const activationUrl = `${window.location.origin}/activate-invite?token=${encodeURIComponent(res.activationToken)}`;
      setIssuedToken({
        email: res.invitation.email,
        token: res.activationToken,
        activationUrl,
        emailStatus: res.emailDelivery?.status || 'UNCONFIGURED'
      });
      setInvForm({ email: '', full_name: '', role: 'COLLEGE_ADMIN', college_id: invForm.college_id });
      setNotice(
        res.emailDelivery?.sent
          ? 'Invitation created and emailed successfully.'
          : `Invitation created (email status: ${res.emailDelivery?.status || 'UNCONFIGURED'}). Copy the activation link below.`
      );
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevokeInvitation = async (id) => {
    setError('');
    try {
      await onboardingApi(`/invitations/${id}/revoke`, 'POST', {});
      setNotice('Invitation revoked.');
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const copyToken = () => {
    const value = issuedToken?.activationUrl || issuedToken?.token;
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold">
          {mode === 'applications' && <><FileText className="w-5 h-5 text-indigo-500" /> College Onboarding Applications</>}
          {mode === 'licenses' && <><CreditCard className="w-5 h-5 text-indigo-500" /> Subscriptions & Licensing</>}
          {mode === 'invitations' && <><KeyRound className="w-5 h-5 text-indigo-500" /> Secure Onboarding Invitations</>}
          {mode === 'audit-logs' && <><ShieldAlert className="w-5 h-5 text-indigo-500" /> Security & Audit Logs</>}
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-sm">{error}</div>}
      {notice && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 text-sm">{notice}</div>}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-slate-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading...
        </div>
      ) : mode === 'applications' ? (
        <div className="space-y-6">
          <form onSubmit={handleSubmitApplication} className="glass-card p-5 rounded-2xl grid grid-cols-1 md:grid-cols-3 gap-3">
            <input required placeholder="College Name *" value={appForm.college_name} onChange={(e) => setAppForm({ ...appForm, college_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <input required type="email" placeholder="Official Email *" value={appForm.official_email} onChange={(e) => setAppForm({ ...appForm, official_email: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <input placeholder="Contact Person" value={appForm.contact_person} onChange={(e) => setAppForm({ ...appForm, contact_person: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <input placeholder="Contact Number" value={appForm.contact_number} onChange={(e) => setAppForm({ ...appForm, contact_number: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <input placeholder="University / Affiliation" value={appForm.affiliation} onChange={(e) => setAppForm({ ...appForm, affiliation: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <button type="submit" className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">
              <Plus className="w-4 h-4" /> Submit Application
            </button>
          </form>

          <div className="glass-card rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 text-left text-slate-500">
                <tr>
                  <th className="p-3">College</th>
                  <th className="p-3">Official Email</th>
                  <th className="p-3">Affiliation</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {applications.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500">No onboarding applications yet.</td></tr>
                ) : applications.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="p-3 font-medium">{a.college_name}</td>
                    <td className="p-3">{a.official_email}</td>
                    <td className="p-3">{a.affiliation || '—'}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${STATUS_BADGE[a.status] || ''}`}>{a.status}</span></td>
                    <td className="p-3 text-right space-x-2">
                      {['PENDING', 'UNDER_REVIEW', 'CHANGES_REQUESTED'].includes(a.status) && (
                        <>
                          <button onClick={() => handleReviewApplication(a.id, 'APPROVED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs hover:bg-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>
                          <button onClick={() => handleReviewApplication(a.id, 'REJECTED')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs hover:bg-rose-700"><XCircle className="w-3.5 h-3.5" /> Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : mode === 'licenses' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {plans.map((p) => (
              <div key={p.id} className="glass-card p-4 rounded-2xl">
                <div className="font-bold text-indigo-600">{p.name}</div>
                <div className="text-xs text-slate-500 mt-1">{p.description}</div>
                <div className="text-xs mt-3 space-y-1">
                  <div>Max Students: <b>{p.max_students}</b></div>
                  <div>Max Teachers: <b>{p.max_teachers}</b></div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleActivateLicense} className="glass-card p-5 rounded-2xl grid grid-cols-1 md:grid-cols-4 gap-3">
            <select required value={licForm.college_id} onChange={(e) => setLicForm({ ...licForm, college_id: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm">
              <option value="">Select College...</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </select>
            <select value={licForm.plan_code} onChange={(e) => setLicForm({ ...licForm, plan_code: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm">
              {plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select>
            <input type="number" min={1} value={licForm.duration_days} onChange={(e) => setLicForm({ ...licForm, duration_days: e.target.value })} placeholder="Duration (days)" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">Activate / Renew License</button>
          </form>

          <div className="glass-card rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 text-left text-slate-500">
                <tr>
                  <th className="p-3">College</th>
                  <th className="p-3">Plan</th>
                  <th className="p-3">Limits</th>
                  <th className="p-3">Expires</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {licenses.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500">No licenses activated yet.</td></tr>
                ) : licenses.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="p-3 font-medium">{l.college_name}</td>
                    <td className="p-3">{l.plan_code}</td>
                    <td className="p-3 text-xs">{l.max_students} students / {l.max_teachers} teachers</td>
                    <td className="p-3 text-xs">{new Date(l.expires_at).toLocaleDateString()}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${STATUS_BADGE[l.status] || ''}`}>{l.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : mode === 'invitations' ? (
        <div className="space-y-6">
          <form onSubmit={handleCreateInvitation} className="glass-card p-5 rounded-2xl grid grid-cols-1 md:grid-cols-5 gap-3">
            <input required placeholder="Full Name *" value={invForm.full_name} onChange={(e) => setInvForm({ ...invForm, full_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <input required type="email" placeholder="Official Email *" value={invForm.email} onChange={(e) => setInvForm({ ...invForm, email: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm" />
            <select value={invForm.role} onChange={(e) => setInvForm({ ...invForm, role: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm">
              <option value="COLLEGE_ADMIN">College Admin</option>
              <option value="TEACHER">Teacher</option>
              <option value="STUDENT">Student</option>
              <option value="HR_ADMIN">HR Admin</option>
            </select>
            <select required value={invForm.college_id} onChange={(e) => setInvForm({ ...invForm, college_id: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-white/10 bg-transparent text-sm">
              <option value="">Select College...</option>
              {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">Create Invite</button>
          </form>

          {issuedToken && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
              <div className="text-xs break-all">
                <div className="font-semibold text-amber-700 dark:text-amber-400">
                  One-Time Activation Link for {issuedToken.email} (email: {issuedToken.emailStatus}, shown once)
                </div>
                <code className="block mt-1">{issuedToken.activationUrl}</code>
              </div>
              <button onClick={copyToken} className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold">
                {copied ? <><Check className="w-3.5 h-3.5" /> Copied</> : <><Copy className="w-3.5 h-3.5" /> Copy</>}
              </button>
            </div>
          )}

          <div className="glass-card rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 dark:border-white/10 text-left text-slate-500">
                <tr>
                  <th className="p-3">Recipient</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">College</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500">No invitations sent yet.</td></tr>
                ) : invitations.map((inv) => (
                  <tr key={inv.id} className="border-b border-slate-100 dark:border-white/5">
                    <td className="p-3"><div className="font-medium">{inv.full_name}</div><div className="text-xs text-slate-500">{inv.email}</div></td>
                    <td className="p-3 text-xs font-semibold">{inv.role}</td>
                    <td className="p-3 text-xs">{inv.college_name}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 text-xs font-semibold rounded-full border ${STATUS_BADGE[inv.status] || ''}`}>{inv.status}</span></td>
                    <td className="p-3 text-right">
                      {inv.status === 'PENDING' && (
                        <button onClick={() => handleRevokeInvitation(inv.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600/10 text-rose-600 border border-rose-500/20 text-xs hover:bg-rose-600/20">
                          <Ban className="w-3.5 h-3.5" /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="glass-card rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-white/10 text-left text-slate-500">
              <tr>
                <th className="p-3">Timestamp</th>
                <th className="p-3">Action</th>
                <th className="p-3">Entity</th>
                <th className="p-3">College</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr><td colSpan={4} className="p-8 text-center text-slate-500">No audit events recorded yet.</td></tr>
              ) : auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 dark:border-white/5">
                  <td className="p-3 text-xs text-slate-500">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="p-3 font-mono text-xs font-semibold">{log.action}</td>
                  <td className="p-3 text-xs">{log.target_entity}</td>
                  <td className="p-3 text-xs">{log.college_name || 'Platform'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
