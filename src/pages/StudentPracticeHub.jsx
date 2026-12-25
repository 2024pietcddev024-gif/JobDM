import React, { lazy, Suspense } from 'react';
import { Terminal, Brain, History, Briefcase, Award, Loader2 } from 'lucide-react';

const CodingSandbox = lazy(() => import('./CodingSandbox'));
const Aptitude = lazy(() => import('./Aptitude'));
const HistoryPage = lazy(() => import('./History'));
const StudentJobs = lazy(() => import('./StudentJobs'));
const Leaderboard = lazy(() => import('./Leaderboard'));

const PRACTICE_TABS = [
  { id: 'coding', label: 'Coding Practice', icon: Terminal },
  { id: 'aptitude', label: 'Aptitude', icon: Brain },
  { id: 'history', label: 'Practice History', icon: History },
  { id: 'jobs', label: 'Campus Jobs', icon: Briefcase },
  { id: 'leaderboard', label: 'Leaderboard', icon: Award }
];

export default function StudentPracticeHub({
  activeTab = 'coding',
  onTabChange,
  onNavigate,
  onSelectSessionReport
}) {
  const safeTab = PRACTICE_TABS.some((t) => t.id === activeTab) ? activeTab : 'coding';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="space-y-1.5">
        <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit'] tracking-tight">
          Practice
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Sharpen your coding and aptitude skills, review past interviews, and explore campus opportunities.
        </p>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="border-b border-slate-200 dark:border-white/10 -mx-4 px-4 lg:mx-0 lg:px-0 overflow-x-auto no-scrollbar">
        <nav className="flex items-center gap-1 min-w-max" role="tablist" aria-label="Practice tabs">
          {PRACTICE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === safeTab;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onTabChange ? onTabChange(tab.id) : onNavigate('student-practice', { tab: tab.id })}
                className={`relative flex items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors whitespace-nowrap rounded-t-xl ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 dark:bg-indigo-500/10'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <Suspense
        fallback={
          <div className="min-h-[35vh] flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600 dark:text-indigo-400" />
          </div>
        }
      >
        {safeTab === 'coding' && <CodingSandbox />}
        {safeTab === 'aptitude' && <Aptitude onNavigate={onNavigate} />}
        {safeTab === 'history' && (
          <HistoryPage onNavigate={onNavigate} onSelectSessionReport={onSelectSessionReport} />
        )}
        {safeTab === 'jobs' && <StudentJobs onNavigate={onNavigate} />}
        {safeTab === 'leaderboard' && <Leaderboard onNavigate={onNavigate} />}
      </Suspense>
    </div>
  );
}
