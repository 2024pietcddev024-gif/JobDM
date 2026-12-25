import React from 'react';
import { MessageSquare, Bell, Megaphone } from 'lucide-react';
import ChatWorkspace from '../components/mentorship/ChatWorkspace';
import NotificationsView from '../components/mentorship/NotificationsView';
import NoticesFeedView from '../components/mentorship/NoticesFeedView';
import { useMentorship } from '../context/MentorshipContext';

export default function StudentCommunication({
  activeTab = 'messages',
  initialTeacherId = null,
  onTabChange,
  onNavigate
}) {
  const { unreadMessages = 0, unreadNotifications = 0 } = useMentorship() || {};
  const safeTab = ['messages', 'notifications', 'notices'].includes(activeTab) ? activeTab : 'messages';

  const tabs = [
    { id: 'messages', label: 'Messages', icon: MessageSquare, count: unreadMessages },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadNotifications },
    { id: 'notices', label: 'College Notices', icon: Megaphone, count: 0 }
  ];

  const handleSelectTab = (tabId) => {
    if (onTabChange) onTabChange(tabId);
    else if (onNavigate) onNavigate('student-communication', { tab: tabId });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="space-y-1.5">
        <h1 className="text-2xl lg:text-3xl font-black text-slate-900 dark:text-white font-['Outfit'] tracking-tight">
          Communication
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Stay connected with your teachers through real-time messages and important notifications.
        </p>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="border-b border-slate-200 dark:border-white/10 -mx-4 px-4 lg:mx-0 lg:px-0 overflow-x-auto no-scrollbar">
        <nav className="flex items-center gap-1 min-w-max" role="tablist" aria-label="Communication tabs">
          {tabs.map((tab) => {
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
                {tab.count > 0 && (
                  <span className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                    isActive
                      ? 'bg-indigo-600 text-white'
                      : 'bg-rose-500 text-white'
                  }`}>
                    {tab.count}
                  </span>
                )}
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Tab Content */}
      <div role="tabpanel">
        {safeTab === 'messages' ? (
          <ChatWorkspace
            initialOtherUserId={initialTeacherId}
            onOpenConnect={() => onNavigate && onNavigate('profile')}
          />
        ) : safeTab === 'notices' ? (
          <NoticesFeedView />
        ) : (
          <NotificationsView onNavigate={onNavigate} isTeacher={false} />
        )}
      </div>
    </div>
  );
}
