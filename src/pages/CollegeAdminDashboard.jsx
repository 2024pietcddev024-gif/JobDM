import React, { useState, useEffect } from 'react';
import { 
  Building2, Users, Layers, ShieldCheck, GraduationCap, 
  Activity, Star, Target, TrendingUp, Trophy, Zap, 
  Briefcase, Calendar, ChevronRight, Upload, Download, 
  FileSpreadsheet, Key, RefreshCw, FileText, CheckCircle, 
  AlertTriangle, Search, Bell, BarChart3, Settings as SettingsIcon,
  Loader2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchCollegeAdminApi } from '../components/college-admin/adminApi';

// Sub-components for each of the 11 System Modules
import OverviewTab from '../components/college-admin/OverviewTab';
import StudentsTab from '../components/college-admin/StudentsTab';
import FacultyTab from '../components/college-admin/FacultyTab';
import DepartmentsTab from '../components/college-admin/DepartmentsTab';
import BatchesTab from '../components/college-admin/BatchesTab';
import BulkOnboardTab from '../components/college-admin/BulkOnboardTab';
import PlacementsTab from '../components/college-admin/PlacementsTab';
import AnalyticsTab from '../components/college-admin/AnalyticsTab';
import PlacementReadinessTab from '../components/college-admin/PlacementReadinessTab';
import NoticesTab from '../components/college-admin/NoticesTab';
import ReportsTab from '../components/college-admin/ReportsTab';
import SettingsTab from '../components/college-admin/SettingsTab';

export default function CollegeAdminDashboard({ initialTab = 'overview', onNavigate }) {
  const { user } = useAuth();
  
  // Normalize initialTab with backwards compatibility aliases
  const normalizeTab = (tab) => {
    if (!tab) return 'overview';
    if (tab === 'tutors') return 'faculty';
    if (tab === 'companies') return 'placements';
    if (tab === 'college') return 'settings';
    return tab;
  };

  const [activeTab, setActiveTab] = useState(normalizeTab(initialTab));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Shared Institutional State
  const [college, setCollege] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [faculty, setFaculty] = useState([]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(normalizeTab(initialTab));
    }
  }, [initialTab]);

  const loadInitialData = async () => {
    try {
      setLoading(true);
      setError('');
      const [col, depts, bats, tuts] = await Promise.all([
        fetchCollegeAdminApi('/college').catch(() => null),
        fetchCollegeAdminApi('/departments').catch(() => []),
        fetchCollegeAdminApi('/batches').catch(() => []),
        fetchCollegeAdminApi('/tutors').catch(() => [])
      ]);
      if (col) setCollege(col);
      setDepartments(depts || []);
      setBatches(bats || []);
      setFaculty(tuts || []);
    } catch (err) {
      setError(err.message || 'Failed to load college resources');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.campus?.role === 'COLLEGE_ADMIN') {
      loadInitialData();
    }
  }, [user]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setError('');
    if (onNavigate) {
      const navMap = {
        'overview': 'college-admin-overview',
        'students': 'college-admin-students',
        'faculty': 'college-admin-faculty',
        'departments': 'college-admin-departments',
        'batches': 'college-admin-batches',
        'bulk-provision': 'college-admin-bulk',
        'placements': 'college-admin-placements',
        'readiness': 'college-admin-readiness',
        'analytics': 'college-admin-analytics',
        'notices': 'college-admin-notices',
        'reports': 'college-admin-reports',
        'settings': 'college-admin-settings'
      };
      onNavigate(navMap[tabId] || 'college-admin-overview');
    }
  };

  const tabList = [
    { id: 'overview', label: '1. Dashboard', icon: Activity },
    { id: 'students', label: '2. Students', icon: GraduationCap },
    { id: 'faculty', label: '3. Faculty', icon: Users },
    { id: 'departments', label: '4. Departments', icon: Layers },
    { id: 'batches', label: '5. Batches', icon: Calendar },
    { id: 'bulk-provision', label: '6. Bulk Onboard', icon: FileSpreadsheet, badge: 'Roster' },
    { id: 'placements', label: '7. Placements', icon: Briefcase, badge: 'Drives' },
    { id: 'readiness', label: '8. Placement Readiness', icon: Target },
    { id: 'analytics', label: '9. AI Analytics', icon: BarChart3 },
    { id: 'notices', label: '10. Notices', icon: Bell },
    { id: 'reports', label: '11. Reports & Export', icon: FileText },
    { id: 'settings', label: '12. Settings & Sec', icon: ShieldCheck }
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Banner Alert / Error */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-[#DC2626] dark:text-rose-300 flex items-center justify-between text-xs shadow-sm">
          <span>{error}</span>
          <button onClick={loadInitialData} className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 font-bold">
            Retry
          </button>
        </div>
      )}

      {/* Tabs Navigation Bar */}
      <div className="flex border border-[#DCE2EF] dark:border-white/10 overflow-x-auto no-scrollbar gap-1.5 p-1.5 bg-white dark:bg-slate-900/40 rounded-2xl shadow-sm">
        {tabList.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl whitespace-nowrap transition-all flex items-center gap-2 ${
                isActive
                  ? 'bg-[#5145E5] text-white shadow-md shadow-[#5145E5]/25 font-extrabold'
                  : 'text-[#536179] hover:text-[#172033] hover:bg-[#F5F7FC] dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/5'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#536179] dark:text-slate-400'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                  isActive ? 'bg-white/20 text-white' : 'bg-[#EDE9FE] text-[#5145E5] dark:bg-indigo-500/20 dark:text-indigo-300'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Tab Module Content */}
      <div className="animate-in fade-in duration-200">
        {activeTab === 'overview' && (
          <OverviewTab
            college={college}
            onNavigateTab={handleTabChange}
          />
        )}

        {activeTab === 'students' && (
          <StudentsTab
            departments={departments}
            batches={batches}
            onNavigateTab={handleTabChange}
          />
        )}

        {activeTab === 'faculty' && (
          <FacultyTab
            departments={departments}
            batches={batches}
          />
        )}

        {activeTab === 'departments' && (
          <DepartmentsTab
            faculty={faculty}
            onRefreshData={loadInitialData}
          />
        )}

        {activeTab === 'batches' && (
          <BatchesTab
            departments={departments}
            faculty={faculty}
            onRefreshData={loadInitialData}
          />
        )}

        {activeTab === 'bulk-provision' && (
          <BulkOnboardTab
            college={college}
            onRefreshData={loadInitialData}
          />
        )}

        {activeTab === 'placements' && (
          <PlacementsTab
            college={college}
            onRefreshData={loadInitialData}
          />
        )}

        {activeTab === 'readiness' && (
          <PlacementReadinessTab
            departments={departments}
            batches={batches}
            faculty={faculty}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsTab />
        )}

        {activeTab === 'notices' && (
          <NoticesTab
            departments={departments}
            batches={batches}
            onRefreshData={loadInitialData}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsTab
            college={college}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            college={college}
            onRefreshCollege={loadInitialData}
          />
        )}
      </div>
    </div>
  );
}
