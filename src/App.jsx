import React, { useState, lazy, Suspense } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { InterviewProvider } from './context/InterviewContext';
import { AptitudeProvider } from './context/AptitudeContext';
import { ThemeProvider } from './context/ThemeContext';
import { MentorshipProvider } from './context/MentorshipContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import AuthModal from './components/AuthModal';

// Code-split route-level components for optimal First Contentful Paint (FCP)
const Dashboard = lazy(() => import('./pages/Dashboard'));
const NewInterview = lazy(() => import('./pages/NewInterview'));
const InterviewSession = lazy(() => import('./pages/InterviewSession'));
const InterviewReport = lazy(() => import('./pages/InterviewReport'));
const History = lazy(() => import('./pages/History'));
const CodingSandbox = lazy(() => import('./pages/CodingSandbox'));
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const Profile = lazy(() => import('./pages/Profile'));
const Aptitude = lazy(() => import('./pages/Aptitude'));
const AptitudeSetup = lazy(() => import('./pages/AptitudeSetup'));
const AptitudeQuiz = lazy(() => import('./pages/AptitudeQuiz'));
const AptitudeResult = lazy(() => import('./pages/AptitudeResult'));
const RegistrarDashboard = lazy(() => import('./pages/RegistrarDashboard'));
const CollegeAdminDashboard = lazy(() => import('./pages/CollegeAdminDashboard'));
const TutorDashboard = lazy(() => import('./pages/TutorDashboard'));
const HRDashboard = lazy(() => import('./pages/HRDashboard'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const UnifiedAuth = lazy(() => import('./pages/UnifiedAuth'));
const ActivateInvite = lazy(() => import('./pages/ActivateInvite'));
const StudentJobs = lazy(() => import('./pages/StudentJobs'));
const StudentLearningHub = lazy(() => import('./pages/StudentLearningHub'));
const StudentCommunication = lazy(() => import('./pages/StudentCommunication'));
const StudentPracticeHub = lazy(() => import('./pages/StudentPracticeHub'));

import { ShieldAlert, Loader2 } from 'lucide-react';

function RouteLoader() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center space-y-3 animate-in fade-in duration-200">
      <Loader2 className="w-8 h-8 text-indigo-600 dark:text-indigo-400 animate-spin" />
      <p className="text-xs font-semibold text-slate-500 tracking-wide uppercase">Loading Interface...</p>
    </div>
  );
}

export const getDashboardForRole = (role) => {
  switch (role) {
    case 'TUTOR':
      return 'teacher-dashboard';
    case 'HR':
      return 'hr-dashboard';
    case 'SUPER_ADMIN':
      return 'registrar-overview';
    case 'COLLEGE_ADMIN':
      return 'college-admin-overview';
    case 'STUDENT':
    default:
      return 'dashboard';
  }
};

function AccessDenied({ role, onNavigate }) {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center animate-in fade-in">
      <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-4">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2 font-['Outfit']">Access Denied</h2>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mb-6">
        You do not have permission to access this resource with your current account privileges.
      </p>
      <button
        onClick={() => onNavigate(getDashboardForRole(role))}
        className="px-6 py-2.5 rounded-xl glow-btn text-white font-semibold text-sm transition-all shadow-md shadow-indigo-600/30"
      >
        Go to Your Dashboard
      </button>
    </div>
  );
}

// Parse browser URL into internal page + tab state so refresh & back/forward preserve active hub tab
const VALID_LEARNING_TABS = ['tasks', 'progress', 'assistant', 'feedback'];
const VALID_COMM_TABS = ['messages', 'notifications', 'notices'];
const VALID_PRACTICE_TABS = ['coding', 'aptitude', 'history', 'jobs', 'leaderboard'];

function parseRouteFromLocation() {
  if (typeof window === 'undefined') {
    return { page: null, learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab');

  if (path === '/student/learning') {
    const learningTab = VALID_LEARNING_TABS.includes(rawTab) ? rawTab : 'tasks';
    const learningTasksView = params.get('view') === 'all' ? 'all' : 'daily';
    return { page: 'student-learning', learningTab, learningTasksView, commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  if (path === '/student/communication') {
    const commTab = VALID_COMM_TABS.includes(rawTab) ? rawTab : 'messages';
    return { page: 'student-communication', learningTab: 'tasks', learningTasksView: 'daily', commTab, practiceTab: 'coding', teacherId: params.get('teacherId') || null };
  }
  if (path === '/student/practice') {
    const practiceTab = VALID_PRACTICE_TABS.includes(rawTab) ? rawTab : 'coding';
    return { page: 'student-practice', learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab, teacherId: null };
  }
  if (path === '/activate-invite') {
    return { page: 'activate-invite', learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  if (path === '/dashboard') {
    return { page: 'dashboard', learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  if (path === '/new-interview') {
    return { page: 'new-interview', learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  if (path === '/profile') {
    return { page: 'profile', learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
  }
  return { page: null, learningTab: 'tasks', learningTasksView: 'daily', commTab: 'messages', practiceTab: 'coding', teacherId: null };
}

function buildUrlForRoute(pageId, opts = {}) {
  const params = new URLSearchParams();
  if (pageId === 'student-learning') {
    const tab = VALID_LEARNING_TABS.includes(opts.tab) ? opts.tab : 'tasks';
    params.set('tab', tab);
    if (tab === 'tasks' && opts.view === 'all') params.set('view', 'all');
    return `/student/learning?${params.toString()}`;
  }
  if (pageId === 'student-communication') {
    const tab = VALID_COMM_TABS.includes(opts.tab) ? opts.tab : 'messages';
    params.set('tab', tab);
    if (opts.teacherId) params.set('teacherId', opts.teacherId);
    return `/student/communication?${params.toString()}`;
  }
  if (pageId === 'student-practice') {
    const tab = VALID_PRACTICE_TABS.includes(opts.tab) ? opts.tab : 'coding';
    params.set('tab', tab);
    return `/student/practice?${params.toString()}`;
  }
  if (pageId === 'dashboard') return '/dashboard';
  if (pageId === 'new-interview') return '/new-interview';
  if (pageId === 'profile') return '/profile';
  return '/';
}

// Map legacy route IDs to unified hub route + tab options
function normalizeLegacyRoute(pageId, opts = {}) {
  switch (pageId) {
    case 'student-daily-tasks':
      return { page: 'student-learning', opts: { ...opts, tab: 'tasks', view: 'daily' } };
    case 'student-assignments':
      return { page: 'student-learning', opts: { ...opts, tab: 'tasks', view: 'all' } };
    case 'student-progress':
      return { page: 'student-learning', opts: { ...opts, tab: 'progress' } };
    case 'student-ai-assistant':
      return { page: 'student-learning', opts: { ...opts, tab: 'assistant' } };
    case 'student-feedback':
      return { page: 'student-learning', opts: { ...opts, tab: 'feedback' } };
    case 'student-messages':
      return { page: 'student-communication', opts: { ...opts, tab: 'messages' } };
    case 'student-notifications':
      return { page: 'student-communication', opts: { ...opts, tab: 'notifications' } };
    default:
      return { page: pageId, opts };
  }
}

export function AppContent() {
  const { user, isAuthenticated } = useAuth();
  const initialLoc = React.useMemo(() => parseRouteFromLocation(), []);
  const [currentPage, setCurrentPage] = useState(() => {
    if (!isAuthenticated) return 'landing';
    return initialLoc.page || getDashboardForRole(user?.campus?.role);
  });
  const [learningTab, setLearningTab] = useState(initialLoc.learningTab);
  const [learningTasksView, setLearningTasksView] = useState(initialLoc.learningTasksView);
  const [commTab, setCommTab] = useState(initialLoc.commTab);
  const [commTeacherId, setCommTeacherId] = useState(initialLoc.teacherId);
  const [practiceTab, setPracticeTab] = useState(initialLoc.practiceTab);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('interviewiq_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const [selectedReportSession, setSelectedReportSession] = useState(null);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('interviewiq_sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  };

  // Sync browser back/forward buttons
  React.useEffect(() => {
    const handlePopState = () => {
      if (!isAuthenticated) {
        setCurrentPage('landing');
        return;
      }
      const loc = parseRouteFromLocation();
      const targetPage = loc.page || getDashboardForRole(user?.campus?.role);
      setCurrentPage(targetPage);
      setLearningTab(loc.learningTab);
      setLearningTasksView(loc.learningTasksView);
      setCommTab(loc.commTab);
      setCommTeacherId(loc.teacherId);
      setPracticeTab(loc.practiceTab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isAuthenticated, user?.campus?.role]);

  // Auto-redirect based on authentication state changes (login/logout)
  React.useEffect(() => {
    if (isAuthenticated && (currentPage === 'landing' || currentPage.startsWith('auth-') || currentPage === 'admin-login' || currentPage === 'admin')) {
      const loc = parseRouteFromLocation();
      const role = user?.campus?.role;
      const isStudentUser = !role || role === 'STUDENT';
      const targetDashboard = (isStudentUser && loc.page) ? loc.page : getDashboardForRole(role);
      setCurrentPage(targetDashboard);
    } else if (!isAuthenticated && currentPage !== 'landing' && !currentPage.startsWith('auth-') && currentPage !== 'admin-login' && currentPage !== 'admin') {
      setCurrentPage('landing');
    }
  }, [isAuthenticated, user?.campus?.role, currentPage]);

  const handleNavigate = (rawPageId, rawOpts = {}) => {
    const { page: pageId, opts } = normalizeLegacyRoute(rawPageId, rawOpts);

    if (pageId === 'student-learning') {
      const nextTab = VALID_LEARNING_TABS.includes(opts.tab) ? opts.tab : (opts.tab ? 'tasks' : learningTab);
      const nextView = opts.view || (opts.tab === 'tasks' ? 'daily' : learningTasksView);
      setLearningTab(nextTab);
      setLearningTasksView(nextView);
      const nextUrl = buildUrlForRoute('student-learning', { tab: nextTab, view: nextView });
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    } else if (pageId === 'student-communication') {
      const nextTab = VALID_COMM_TABS.includes(opts.tab) ? opts.tab : commTab;
      setCommTab(nextTab);
      setCommTeacherId(opts.teacherId || null);
      const nextUrl = buildUrlForRoute('student-communication', { tab: nextTab, teacherId: opts.teacherId || null });
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    } else if (pageId === 'student-practice') {
      const nextTab = VALID_PRACTICE_TABS.includes(opts.tab) ? opts.tab : practiceTab;
      setPracticeTab(nextTab);
      const nextUrl = buildUrlForRoute('student-practice', { tab: nextTab });
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    } else if (['dashboard', 'new-interview', 'profile'].includes(pageId)) {
      const nextUrl = buildUrlForRoute(pageId);
      if (window.location.pathname !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    } else if (window.location.pathname.startsWith('/student/')) {
      window.history.pushState({}, '', '/');
    }

    setCurrentPage(pageId);
    setIsSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderPage = () => {
    const role = user?.campus?.role || 'STUDENT';
    const isSuperAdmin = role === 'SUPER_ADMIN';
    const isTeacher = role === 'TUTOR' || isSuperAdmin;
    const isHR = role === 'HR' || isSuperAdmin;
    const isCollegeAdmin = role === 'COLLEGE_ADMIN' || isSuperAdmin;

    // If a user lands on 'dashboard' (or default) and is authenticated, enforce portal routing
    if ((currentPage === 'dashboard' || currentPage === '') && user) {
      if (role === 'TUTOR') return <TutorDashboard initialTab="overview" onNavigate={handleNavigate} />;
      if (role === 'SUPER_ADMIN') return <RegistrarDashboard initialTab="overview" onNavigate={handleNavigate} />;
      if (role === 'COLLEGE_ADMIN') return <CollegeAdminDashboard initialTab="overview" onNavigate={handleNavigate} />;
      if (role === 'HR') return <HRDashboard initialTab="overview" onNavigate={handleNavigate} />;
    }

    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={handleNavigate} onSelectSessionReport={setSelectedReportSession} />;
      case 'new-interview':
        return <NewInterview onNavigate={handleNavigate} />;
      case 'interview-session':
        return <InterviewSession onNavigate={handleNavigate} onSessionFinished={setSelectedReportSession} />;
      case 'report':
        return <InterviewReport session={selectedReportSession} onNavigate={handleNavigate} />;
      case 'history':
        return <History onNavigate={handleNavigate} onSelectSessionReport={setSelectedReportSession} />;
      case 'coding-sandbox':
        return <CodingSandbox />;
      case 'aptitude':
        return <Aptitude onNavigate={handleNavigate} />;
      case 'aptitude-setup':
        return <AptitudeSetup onNavigate={handleNavigate} />;
      case 'aptitude-quiz':
        return <AptitudeQuiz onNavigate={handleNavigate} />;
      case 'aptitude-result':
        return <AptitudeResult onNavigate={handleNavigate} />;
      case 'student-jobs':
      case 'jobs':
        return <StudentJobs onNavigate={handleNavigate} />;
      case 'leaderboard':
        return <Leaderboard />;
      case 'profile':
        return <Profile onNavigate={handleNavigate} />;
      case 'student-practice':
        return (
          <StudentPracticeHub
            activeTab={practiceTab}
            onTabChange={(tab) => handleNavigate('student-practice', { tab })}
            onNavigate={handleNavigate}
            onSelectSessionReport={setSelectedReportSession}
          />
        );
      case 'student-learning':
        return (
          <StudentLearningHub
            activeTab={learningTab}
            tasksView={learningTasksView}
            onTabChange={(tab) => handleNavigate('student-learning', { tab, view: learningTasksView })}
            onTasksViewChange={(view) => handleNavigate('student-learning', { tab: 'tasks', view })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-communication':
        return (
          <StudentCommunication
            activeTab={commTab}
            initialTeacherId={commTeacherId}
            onTabChange={(tab) => handleNavigate('student-communication', { tab })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-daily-tasks':
        return (
          <StudentLearningHub
            activeTab="tasks"
            tasksView="daily"
            onTabChange={(tab) => handleNavigate('student-learning', { tab })}
            onTasksViewChange={(view) => handleNavigate('student-learning', { tab: 'tasks', view })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-assignments':
        return (
          <StudentLearningHub
            activeTab="tasks"
            tasksView="all"
            onTabChange={(tab) => handleNavigate('student-learning', { tab })}
            onTasksViewChange={(view) => handleNavigate('student-learning', { tab: 'tasks', view })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-progress':
        return (
          <StudentLearningHub
            activeTab="progress"
            onTabChange={(tab) => handleNavigate('student-learning', { tab })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-ai-assistant':
        return (
          <StudentLearningHub
            activeTab="assistant"
            onTabChange={(tab) => handleNavigate('student-learning', { tab })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-feedback':
        return (
          <StudentLearningHub
            activeTab="feedback"
            onTabChange={(tab) => handleNavigate('student-learning', { tab })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-messages':
        return (
          <StudentCommunication
            activeTab="messages"
            initialTeacherId={commTeacherId}
            onTabChange={(tab) => handleNavigate('student-communication', { tab })}
            onNavigate={handleNavigate}
          />
        );
      case 'student-notifications':
        return (
          <StudentCommunication
            activeTab="notifications"
            onTabChange={(tab) => handleNavigate('student-communication', { tab })}
            onNavigate={handleNavigate}
          />
        );

      // Super Admin Protected Routes
      case 'registrar':
      case 'registrar-overview':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="overview" onNavigate={handleNavigate} />;
      case 'registrar-colleges':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="colleges" onNavigate={handleNavigate} />;
      case 'registrar-hrs':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="hrs" onNavigate={handleNavigate} />;
      case 'registrar-teachers':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="teachers" onNavigate={handleNavigate} />;
      case 'registrar-departments':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="departments" onNavigate={handleNavigate} />;
      case 'registrar-batches':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="batches" onNavigate={handleNavigate} />;
      case 'registrar-admins':
        if (!isSuperAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <RegistrarDashboard initialTab="admins" onNavigate={handleNavigate} />;

      // College Admin Protected Routes
      case 'college-admin':
      case 'college-admin-overview':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="overview" onNavigate={handleNavigate} />;
      case 'college-admin-students':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="students" onNavigate={handleNavigate} />;
      case 'college-admin-faculty':
      case 'college-admin-tutors':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="faculty" onNavigate={handleNavigate} />;
      case 'college-admin-departments':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="departments" onNavigate={handleNavigate} />;
      case 'college-admin-batches':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="batches" onNavigate={handleNavigate} />;
      case 'college-admin-bulk':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="bulk-provision" onNavigate={handleNavigate} />;
      case 'college-admin-placements':
      case 'college-admin-companies':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="placements" onNavigate={handleNavigate} />;
      case 'college-admin-readiness':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="readiness" onNavigate={handleNavigate} />;
      case 'college-admin-analytics':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="analytics" onNavigate={handleNavigate} />;
      case 'college-admin-notices':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="notices" onNavigate={handleNavigate} />;
      case 'college-admin-reports':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="reports" onNavigate={handleNavigate} />;
      case 'college-admin-settings':
      case 'college-admin-college':
        if (!isCollegeAdmin) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <CollegeAdminDashboard initialTab="settings" onNavigate={handleNavigate} />;

      // Teacher Protected Routes
      case 'tutor':
      case 'teacher-dashboard':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="overview" onNavigate={handleNavigate} />;
      case 'teacher-batches':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="my batches" onNavigate={handleNavigate} />;
      case 'teacher-students':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="students" onNavigate={handleNavigate} />;
      case 'teacher-daily-tasks':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="daily-tasks" onNavigate={handleNavigate} />;
      case 'teacher-assignments':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="assignments" onNavigate={handleNavigate} />;
      case 'teacher-performance':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="performance" onNavigate={handleNavigate} />;
      case 'teacher-ai-assistant':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="ai-assistant" onNavigate={handleNavigate} />;
      case 'teacher-messages':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="messages" onNavigate={handleNavigate} />;
      case 'teacher-notifications':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="notifications" onNavigate={handleNavigate} />;
      case 'teacher-analytics':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="analytics" onNavigate={handleNavigate} />;
      case 'teacher-profile':
        if (!isTeacher) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <TutorDashboard initialTab="profile" onNavigate={handleNavigate} />;

      // HR Protected Routes
      case 'hr':
      case 'hr-dashboard':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="overview" onNavigate={handleNavigate} />;
      case 'hr-jobs':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="jobs" onNavigate={handleNavigate} />;
      case 'hr-candidates':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="candidates" onNavigate={handleNavigate} />;
      case 'hr-interviews':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="interviews" onNavigate={handleNavigate} />;
      case 'hr-analytics':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="analytics" onNavigate={handleNavigate} />;
      case 'hr-profile':
        if (!isHR) return <AccessDenied role={role} onNavigate={handleNavigate} />;
        return <HRDashboard initialTab="profile" onNavigate={handleNavigate} />;

      case 'landing':
        return <LandingPage onNavigate={handleNavigate} />;
      case 'auth-login':
      case 'admin-login':
      case 'admin':
        return <UnifiedAuth initialMode="login" onNavigate={handleNavigate} />;
      case 'auth-signup':
        return <UnifiedAuth initialMode="signup" onNavigate={handleNavigate} />;
      case 'activate-invite':
        return <ActivateInvite onNavigate={handleNavigate} />;
      default:
        // Fallback for unrecognized routes
        if (!isAuthenticated) return <LandingPage onNavigate={handleNavigate} />;
        
        // Enforce role dashboards on fallback
        if (role === 'TUTOR') return <TutorDashboard initialTab="overview" onNavigate={handleNavigate} />;
        if (role === 'SUPER_ADMIN') return <RegistrarDashboard initialTab="overview" onNavigate={handleNavigate} />;
        if (role === 'COLLEGE_ADMIN') return <CollegeAdminDashboard />;
        if (role === 'HR') return <HRDashboard initialTab="overview" onNavigate={handleNavigate} />;
        return <Dashboard onNavigate={handleNavigate} onSelectSessionReport={setSelectedReportSession} />;
    }
  };

  const isAuthRoute = currentPage === 'landing' || currentPage.startsWith('auth-') || currentPage === 'admin-login' || currentPage === 'admin';

  return (
    <div className="min-h-screen flex flex-col text-slate-900 dark:text-slate-100">
      {!isAuthRoute && (
        <Navbar
          currentPage={currentPage}
          onNavigate={handleNavigate}
          toggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isSidebarOpen={isSidebarOpen}
        />
      )}

      <div className="flex flex-1">
        {!isAuthRoute && (
          <Sidebar
            currentPage={currentPage}
            onNavigate={handleNavigate}
            isSidebarOpen={isSidebarOpen}
            onCloseMobile={() => setIsSidebarOpen(false)}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={toggleSidebarCollapse}
          />
        )}

        <main className={`flex-1 ${isAuthRoute ? '' : 'p-4 lg:p-8 max-w-7xl mx-auto'} w-full`}>
          <Suspense fallback={<RouteLoader />}>
            {renderPage()}
          </Suspense>
        </main>
      </div>

      <AuthModal />
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('JobDM App caught render error:', error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-6 font-sans">
          <div className="max-w-md w-full bg-white dark:bg-slate-800 rounded-3xl p-8 border border-slate-200 dark:border-white/10 shadow-xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-2xl">
              !
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Something went wrong</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              An unexpected render issue occurred. Click reload or reset session to restore application state.
            </p>
            <div className="pt-2 flex gap-3 justify-center">
              <button
                onClick={() => { localStorage.clear(); window.location.href = '/'; }}
                className="px-4 py-2 text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20 rounded-xl transition"
              >
                Reset Session
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition shadow-md shadow-indigo-500/20"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <MentorshipProvider>
            <InterviewProvider>
              <AptitudeProvider>
                <AppContent />
              </AptitudeProvider>
            </InterviewProvider>
          </MentorshipProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}


