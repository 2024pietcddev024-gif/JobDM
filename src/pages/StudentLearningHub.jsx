import React from 'react';
import { CheckSquare, TrendingUp, Bot, MessageSquareQuote } from 'lucide-react';
import StudentMentorship from './StudentMentorship';

const LEARNING_TABS = [
  { id: 'tasks', label: 'Daily Tasks', icon: CheckSquare, section: 'daily-tasks' },
  { id: 'progress', label: 'My Progress', icon: TrendingUp, section: 'progress' },
  { id: 'assistant', label: 'AI Study Assistant', icon: Bot, section: 'ai-assistant' },
  { id: 'feedback', label: 'Teacher Feedback', icon: MessageSquareQuote, section: 'feedback' }
];

export default function StudentLearningHub({
  activeTab = 'tasks',
  tasksView = 'daily',
  onTabChange,
  onTasksViewChange,
  onNavigate
}) {
  const safeTab = LEARNING_TABS.some((t) => t.id === activeTab) ? activeTab : 'tasks';
  const currentTabConfig = LEARNING_TABS.find((t) => t.id === safeTab) || LEARNING_TABS[0];

  const handleSelectTab = (tabId) => {
    if (onTabChange) onTabChange(tabId);
    else if (onNavigate) onNavigate('student-learning', { tab: tabId });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="space-y-1.5">
        <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit'] tracking-tight">
          My Learning Hub
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage your daily practice, track progress, and learn with your teacher and AI assistant.
        </p>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="border-b border-slate-200 dark:border-white/10 -mx-4 px-4 lg:mx-0 lg:px-0 overflow-x-auto no-scrollbar">
        <nav className="flex items-center gap-1 min-w-max" role="tablist" aria-label="My Learning Hub tabs">
          {LEARNING_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === safeTab;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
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

      {/* Active Tab Content (Single mounted StudentMentorship avoids full reload on tab switches) */}
      <div role="tabpanel">
        <StudentMentorship
          embedded
          section={currentTabConfig.section}
          tasksView={tasksView}
          onTasksViewChange={onTasksViewChange}
          onNavigate={onNavigate}
          onMessageTeacher={(teacherId) =>
            onNavigate('student-communication', { tab: 'messages', teacherId })
          }
        />
      </div>
    </div>
  );
}
