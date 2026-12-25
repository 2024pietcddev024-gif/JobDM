import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
import apiClient, { API_URL } from '../services/apiClient';

const MentorshipContext = createContext(null);

export function MentorshipProvider({ children }) {
  const { isAuthenticated, user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [streamConnected, setStreamConnected] = useState(false);

  const listenersRef = useRef(new Map());

  const subscribeEvent = useCallback((eventType, callback) => {
    if (!listenersRef.current.has(eventType)) {
      listenersRef.current.set(eventType, new Set());
    }
    listenersRef.current.get(eventType).add(callback);
    return () => {
      listenersRef.current.get(eventType)?.delete(callback);
    };
  }, []);

  const dispatchEvent = useCallback((eventType, data) => {
    const set = listenersRef.current.get(eventType);
    if (!set) return;
    for (const cb of set) {
      try {
        cb(data);
      } catch (e) {
        console.error('[MentorshipContext listener]', e);
      }
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await apiClient.get('/mentorship/notifications');
      setNotifications(data.notifications || []);
      setUnreadNotifications(data.unreadCount || 0);
    } catch (_) {}
  }, [isAuthenticated]);

  const refreshUnreadMessages = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await apiClient.get('/mentorship/conversations');
      const total = (data.conversations || []).reduce((sum, c) => sum + Number(c.unread_count || 0), 0);
      setUnreadMessages(total);
    } catch (_) {}
  }, [isAuthenticated]);

  const markNotificationRead = useCallback(async (id) => {
    try {
      await apiClient.patch(`/mentorship/notifications/${id}/read`, {});
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadNotifications((prev) => Math.max(0, prev - 1));
    } catch (_) {}
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await apiClient.post('/mentorship/notifications/read-all', {});
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadNotifications(0);
    } catch (_) {}
  }, []);

  // Open SSE real-time stream whenever user is authenticated
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setNotifications([]);
      setUnreadNotifications(0);
      setUnreadMessages(0);
      setStreamConnected(false);
      return;
    }

    refreshNotifications();
    refreshUnreadMessages();

    const token = localStorage.getItem('interviewiq_token');
    if (!token) return;

    const streamUrl = `${API_URL}/mentorship/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(streamUrl);

    es.addEventListener('connected', () => setStreamConnected(true));

    es.addEventListener('notification', (evt) => {
      try {
        const notif = JSON.parse(evt.data);
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notif.id)) return prev;
          return [notif, ...prev].slice(0, 50);
        });
        setUnreadNotifications((c) => c + 1);
        dispatchEvent('notification', notif);
      } catch (_) {}
    });

    es.addEventListener('message', (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.sender_user_id !== user.id) {
          setUnreadMessages((c) => c + 1);
        }
        dispatchEvent('message', msg);
      } catch (_) {}
    });

    es.addEventListener('message_read', (evt) => {
      try {
        dispatchEvent('message_read', JSON.parse(evt.data));
        refreshUnreadMessages();
      } catch (_) {}
    });

    es.addEventListener('assignment_updated', (evt) => {
      try {
        dispatchEvent('assignment_updated', JSON.parse(evt.data));
      } catch (_) {}
    });

    es.addEventListener('connection_updated', (evt) => {
      try {
        dispatchEvent('connection_updated', JSON.parse(evt.data));
      } catch (_) {}
    });

    es.addEventListener('feedback_received', (evt) => {
      try {
        dispatchEvent('feedback_received', JSON.parse(evt.data));
      } catch (_) {}
    });

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [isAuthenticated, user?.id, refreshNotifications, refreshUnreadMessages, dispatchEvent]);

  return (
    <MentorshipContext.Provider
      value={{
        notifications,
        unreadNotifications,
        unreadMessages,
        streamConnected,
        refreshNotifications,
        refreshUnreadMessages,
        markNotificationRead,
        markAllNotificationsRead,
        subscribeEvent
      }}
    >
      {children}
    </MentorshipContext.Provider>
  );
}

export const useMentorship = () => useContext(MentorshipContext);
