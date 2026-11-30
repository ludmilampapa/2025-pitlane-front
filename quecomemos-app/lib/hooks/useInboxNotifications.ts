'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '@/lib/config/api';
import { useUser } from '@/lib/contexts/UserContext';

export type InboxNotificationType =
  | 'voting'
  | 'menu_proposal'
  | 'group_invitation'
  | 'badge_unlocked'
  | 'challenge_created'
  | 'challenge_updated'
  | 'challenge_deleted'
  | 'consumption_logged'
  | 'meal_created'
  | 'food_created';

export interface InboxNotification {
  id: string;
  type: InboxNotificationType;
  groupId?: number;
  groupName: string;
  title: string;
  description: string;
  href: string;
  createdAt: string;
  meta?: Record<string, unknown>;
}

interface NotificationsResponse {
  notifications: InboxNotification[];
  counts: {
    total: number;
    voting: number;
    menuProposals: number;
    invitations: number;
    badges?: number;
    challenges?: number;
    consumptions?: number;
    meals?: number;
    foods?: number;
  };
}

const READ_STORAGE_KEY = 'qc_read_notifications_v1';
const READ_EVENT = 'qc-notifications-read-updated';
export const REFRESH_NOTIFICATIONS_EVENT = 'qc-notifications-refresh';

const DEDUP_WINDOW_MS = 2500;
let inflightRequest: { profileId: string; promise: Promise<InboxNotification[] | null> } | null = null;
let cachedResult: { profileId: string; data: InboxNotification[]; fetchedAt: number } | null = null;
const notificationListeners = new Set<(items: InboxNotification[]) => void>();

function notifyListeners(items: InboxNotification[]) {
  notificationListeners.forEach((listener) => listener(items));
}

async function fetchNotificationsShared(
  profileId: string,
  force = false,
): Promise<InboxNotification[] | null> {
  const now = Date.now();
  if (
    !force &&
    cachedResult &&
    cachedResult.profileId === profileId &&
    now - cachedResult.fetchedAt < DEDUP_WINDOW_MS
  ) {
    return cachedResult.data;
  }

  if (inflightRequest && inflightRequest.profileId === profileId) {
    return inflightRequest.promise;
  }

  const promise = (async (): Promise<InboxNotification[] | null> => {
    try {
      const res = await fetch(`${API_BASE_URL}/notifications`, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as NotificationsResponse;
      const list = Array.isArray(data.notifications) ? data.notifications : [];
      cachedResult = { profileId, data: list, fetchedAt: Date.now() };
      notifyListeners(list);
      return list;
    } catch {
      return null;
    }
  })();

  inflightRequest = { profileId, promise };
  promise.finally(() => {
    if (inflightRequest?.promise === promise) {
      inflightRequest = null;
    }
  });
  return promise;
}

export function triggerInboxNotificationsRefresh(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(REFRESH_NOTIFICATIONS_EVENT));
  }
}

function loadReadIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveReadIds(ids: Set<string>) {
  if (typeof window === 'undefined') return;
  try {
    // Keep only the latest 200 IDs to avoid unbounded growth
    const arr = Array.from(ids).slice(-200);
    window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(arr));
    window.dispatchEvent(new Event(READ_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function useInboxNotifications() {
  const { userData } = useUser();
  const profileId = userData?.profile?.id;

  const [notifications, setNotifications] = useState<InboxNotification[]>(() =>
    profileId && cachedResult && cachedResult.profileId === profileId ? cachedResult.data : []
  );
  const [loading, setLoading] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds());

  const fetchNotifications = useCallback(async (force = false) => {
    if (!profileId) {
      setNotifications([]);
      return;
    }

    try {
      setLoading(true);
      const list = await fetchNotificationsShared(profileId, force);
      if (list) {
        setNotifications(list);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    if (!profileId) {
      setNotifications([]);
      return;
    }

    const listener = (items: InboxNotification[]) => {
      setNotifications(items);
    };
    notificationListeners.add(listener);

    void fetchNotifications(false);

    const interval = window.setInterval(() => {
      void fetchNotifications(false);
    }, 20000);

    const handleFocus = () => {
      void fetchNotifications(false);
    };
    const handleRefresh = () => {
      void fetchNotifications(true);
    };
    const handleReadSync = () => {
      setReadIds(loadReadIds());
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener(REFRESH_NOTIFICATIONS_EVENT, handleRefresh);
    window.addEventListener('qc:check-badges', handleRefresh);
    window.addEventListener(READ_EVENT, handleReadSync);

    return () => {
      notificationListeners.delete(listener);
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener(REFRESH_NOTIFICATIONS_EVENT, handleRefresh);
      window.removeEventListener('qc:check-badges', handleRefresh);
      window.removeEventListener(READ_EVENT, handleReadSync);
    };
  }, [fetchNotifications, profileId]);

  const markAsRead = useCallback((id: string) => {
    const next = loadReadIds();
    if (next.has(id)) {
      setReadIds((prev) => (prev.has(id) ? prev : new Set(next)));
      return;
    }
    next.add(id);
    setReadIds(next);
    saveReadIds(next);
  }, []);

  const markAllAsRead = useCallback(() => {
    const next = loadReadIds();
    let changed = false;
    notifications.forEach((n) => {
      if (!next.has(n.id)) {
        next.add(n.id);
        changed = true;
      }
    });
    if (!changed) {
      setReadIds((prev) => {
        const allPresent = notifications.every((n) => prev.has(n.id));
        return allPresent ? prev : new Set(next);
      });
      return;
    }
    setReadIds(next);
    saveReadIds(next);
  }, [notifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.has(n.id)).length,
    [notifications, readIds],
  );

  const refresh = useCallback(() => {
    void fetchNotifications(true);
  }, [fetchNotifications]);

  return {
    notifications,
    loading,
    readIds,
    unreadCount,
    refresh,
    markAsRead,
    markAllAsRead,
  };
}
