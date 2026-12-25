import React from 'react';
import {
  LayoutDashboard, PlayCircle, Code2, GraduationCap, MessageSquare, User,
  HelpCircle, ShieldCheck, Building2, BookOpen, Users,
  Briefcase, Calendar, BarChart3, Settings, FileSpreadsheet,
  Bell, FileText, CheckSquare, TrendingUp, Bot, ClipboardList,
  PanelLeftClose, PanelLeftOpen, Target
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMentorship } from '../context/MentorshipContext';

export default function Sidebar({
  currentPage,
  onNavigate,
  isSidebarOpen,
  onCloseMobile,
  isCollapsed = false,
  onToggleCollapse
}) {
  const { user } = useAuth();
  const { unreadMessages = 0, unreadNotifications = 0 } = useMentorship() || {};
  const role = user?.campus?.role;
  const isStudent = !role || role === 'STUDENT';
  const totalCommUnread = Number(unreadMessages || 0) + Number(unreadNotifications || 0);

  let menuItems = [];

  if (role === 'SUPER_ADMIN') {
    menuItems = [
      { id: 'registrar-overview', label: 'Platform Overview', icon: LayoutDashboard },
      { id: 'registrar-colleges', label: 'Colleges & Licenses', icon: Building2, badge: 'Clients' },
      { id: 'registrar-hrs', label: 'HR & Companies', icon: Briefcase, badge: 'Partners' },
      { id: 'registrar-teachers', label: 'Faculty & Teachers', icon: Users },
      { id: 'registrar-departments', label: 'Departments', icon: BookOpen },
      { id: 'registrar-batches', label: 'Batches', icon: Calendar },
      { id: 'registrar-admins', label: 'College Admins', icon: ShieldCheck }
    ];
  } else if (role === 'COLLEGE_ADMIN') {
    menuItems = [
      { id: 'college-admin-overview', label: '1. Dashboard', icon: LayoutDashboard },
      { id: 'college-admin-students', label: '2. Students', icon: GraduationCap },
      { id: 'college-admin-faculty', label: '3. Faculty', icon: Users },
      { id: 'college-admin-departments', label: '4. Departments', icon: BookOpen },
      { id: 'college-admin-batches', label: '5. Batches', icon: Calendar },
      { id: 'college-admin-bulk', label: '6. Bulk Onboard', icon: FileSpreadsheet, badge: 'Roster' },
      { id: 'college-admin-placements', label: '7. Placements', icon: Briefcase, badge: 'Drives' },
      { id: 'college-admin-readiness', label: '8. Placement Readiness', icon: Target },
      { id: 'college-admin-analytics', label: '9. AI Analytics', icon: BarChart3 },
      { id: 'college-admin-notices', label: '10. Notices', icon: Bell },
      { id: 'college-admin-reports', label: '11. Reports & Export', icon: FileText },
      { id: 'college-admin-settings', label: '12. Settings & Sec', icon: ShieldCheck }
    ];
  } else if (role === 'TUTOR') {
    menuItems = [
      { id: 'teacher-dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'teacher-batches', label: 'My Classes', icon: Building2 },
      { id: 'teacher-students', label: 'My Students', icon: Users },
      { id: 'teacher-daily-tasks', label: 'Daily Tasks', icon: CheckSquare },
      { id: 'teacher-assignments', label: 'Assignments', icon: ClipboardList },
      { id: 'teacher-performance', label: 'Student Performance', icon: TrendingUp },
      { id: 'teacher-ai-assistant', label: 'AI Teaching Assistant', icon: Bot },
      { id: 'teacher-messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages > 0 ? String(unreadMessages) : null },
      { id: 'teacher-notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications > 0 ? String(unreadNotifications) : null },
      { id: 'teacher-analytics', label: 'Reports', icon: BarChart3 },
      { id: 'teacher-profile', label: 'Profile', icon: User }
    ];
  } else if (role === 'HR') {
    menuItems = [
      { id: 'hr-dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'hr-jobs', label: 'Jobs', icon: Briefcase },
      { id: 'hr-candidates', label: 'Candidates', icon: Users },
      { id: 'hr-interviews', label: 'Interviews', icon: Calendar },
      { id: 'hr-analytics', label: 'Analytics', icon: BarChart3 },
      { id: 'hr-profile', label: 'Profile', icon: Settings }
    ];
  } else {
    // Clean, compact 6-item Student Panel navigation
    menuItems = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'new-interview', label: 'Start Interview', icon: PlayCircle },
      {
        id: 'student-practice',
        label: 'Practice',
        icon: Code2,
        matchIds: ['student-practice', 'coding-sandbox', 'aptitude', 'aptitude-setup', 'aptitude-quiz', 'aptitude-result', 'history', 'student-jobs', 'jobs', 'leaderboard']
      },
      {
        id: 'student-learning',
        label: 'My Learning Hub',
        icon: GraduationCap,
        matchIds: ['student-learning', 'student-daily-tasks', 'student-assignments', 'student-progress', 'student-ai-assistant', 'student-feedback']
      },
      {
        id: 'student-communication',
        label: 'Communication',
        icon: MessageSquare,
        badge: totalCommUnread > 0 ? String(totalCommUnread) : null,
        badgeTone: 'count',
        matchIds: ['student-communication', 'student-messages', 'student-notifications']
      },
      { id: 'profile', label: 'Profile', icon: User }
    ];
  }

  const collapseActive = isStudent && isCollapsed;

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 top-16 z-20 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:sticky top-16 left-0 z-30 h-[calc(100vh-4rem)] ${
          collapseActive ? 'lg:w-[72px]' : 'w-60'
        } bg-white dark:bg-[#0b0f19] border-r border-slate-200/90 dark:border-white/10 ${
          collapseActive ? 'px-2.5 py-3.5' : 'px-3 py-4'
        } transition-all duration-200 flex flex-col justify-between shrink-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="space-y-1 overflow-y-auto">
          {/* Header Row */}
          <div className={`flex items-center ${collapseActive ? 'justify-center' : 'justify-between px-2.5'} mb-2`}>
            {!collapseActive && (
              <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                Menu
              </p>
            )}
            {isStudent && onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={collapseActive ? 'Expand sidebar' : 'Collapse sidebar'}
                aria-label={collapseActive ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              >
                {collapseActive ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            )}
          </div>

          {/* Menu Items */}
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              currentPage === item.id ||
              (item.matchIds && item.matchIds.includes(currentPage)) ||
              ((currentPage === 'dashboard' || currentPage === 'college-admin') && item.id === 'college-admin-overview') ||
              ((currentPage === 'dashboard' || currentPage === 'registrar') && item.id === 'registrar-overview') ||
              (item.id === 'college-admin-faculty' && currentPage === 'college-admin-tutors') ||
              (item.id === 'college-admin-placements' && currentPage === 'college-admin-companies') ||
              (item.id === 'college-admin-settings' && currentPage === 'college-admin-college');

            return (
              <button
                key={item.id}
                type="button"
                title={collapseActive ? item.label : undefined}
                onClick={() => onNavigate(item.id)}
                className={`relative w-full flex items-center ${
                  collapseActive ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2'
                } rounded-xl text-[13.5px] transition-all group ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-600/20 text-indigo-700 dark:text-indigo-200 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/5 font-medium'
                }`}
              >
                {/* Crisp left active rail */}
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-indigo-600 dark:bg-indigo-400" />
                )}

                <div className={`flex items-center ${collapseActive ? 'justify-center' : 'gap-2.5 min-w-0'}`}>
                  <Icon
                    className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-300'
                        : 'text-slate-500 dark:text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-300'
                    }`}
                  />
                  {!collapseActive && <span className="truncate">{item.label}</span>}
                </div>

                {!collapseActive && item.badge && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center shrink-0 ${
                      item.badgeTone === 'count'
                        ? 'bg-rose-500 text-white'
                        : isActive
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-white/15 dark:text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}

                {collapseActive && item.badge && (
                  <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#0b0f19]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Footer Banner (hidden when collapsed on Student rail) */}
        {!collapseActive && (
          role === 'SUPER_ADMIN' ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <ShieldCheck className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">Master Admin</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Platform licensing, campus onboarding & HR provisioning.
              </p>
            </div>
          ) : role === 'COLLEGE_ADMIN' ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">College Admin</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Departments, faculty, rosters & batch analytics.
              </p>
            </div>
          ) : role === 'TUTOR' ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">Teacher Portal</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Manage classes, tasks, feedback & student progress.
              </p>
            </div>
          ) : role === 'HR' ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <Briefcase className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">Recruiter Portal</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Jobs, candidates & interview scheduling.
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-1">
                <HelpCircle className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">InterviewIQ</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Your unified AI interview & mentorship workspace.
              </p>
            </div>
          )
        )}
      </aside>
    </>
  );
}
