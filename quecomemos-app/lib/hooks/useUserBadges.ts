import { useState, useEffect, useCallback } from 'react';
import { API_BASE_URL } from '@/lib/config/api';

export interface BadgeData {
  BadgeID: number;
  name: string;
  description: string;
  requirements?: string | null;
  badgeType: string;
  iconUrl?: string;
  earnedAt: string;
  progress?: number;
  maxProgress?: number;
}

export interface LockedBadgeData {
  BadgeID: number;
  name: string;
  description: string;
  requirements?: string | null;
  badgeType: string;
}

interface BadgeProgressEntry {
  badge: {
    BadgeID: number;
    name: string;
    description: string;
    requirements?: string | null;
    badgeType: string;
  };
  isCompleted: boolean;
}

interface BadgeStats {
  totalBadges: number;
  earnedBadges: number;
  completionPercentage: number;
  recentBadges: BadgeData[];
}

export function useUserBadges(profileId?: string) {
  const [badges, setBadges] = useState<BadgeData[]>([]);
  const [lockedBadges, setLockedBadges] = useState<LockedBadgeData[]>([]);
  const [stats, setStats] = useState<BadgeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUserBadges = useCallback(async () => {
    if (!profileId) return;

    try {
      setLoading(true);
      setError(null);

      // Fetch user badges, full badge progress (for unlock requirements), & stats
      const [badgesResponse, statsResponse, progressResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/badges/user/${profileId}`),
        fetch(`${API_BASE_URL}/badges/user/${profileId}/stats`),
        fetch(`${API_BASE_URL}/badges/user/${profileId}/progress`).catch(() => null),
      ]);

      if (!badgesResponse.ok) {
        throw new Error(`Failed to fetch badges: ${badgesResponse.status}`);
      }

      const badgesData = await badgesResponse.json();
      const statsData = statsResponse.ok ? await statsResponse.json() : null;
      const progressData =
        progressResponse && progressResponse.ok ? await progressResponse.json() : null;

      const earnedList: BadgeData[] = Array.isArray(badgesData) ? badgesData : [];
      const earnedIds = new Set(earnedList.map((b) => b.BadgeID));

      const lockedList: LockedBadgeData[] = Array.isArray(progressData)
        ? (progressData as BadgeProgressEntry[])
            .filter((entry) => !entry.isCompleted && entry.badge && !earnedIds.has(entry.badge.BadgeID))
            .map((entry) => ({
              BadgeID: entry.badge.BadgeID,
              name: entry.badge.name,
              description: entry.badge.description,
              requirements: entry.badge.requirements ?? null,
              badgeType: entry.badge.badgeType,
            }))
        : [];

      setBadges(earnedList);
      setLockedBadges(lockedList);
      setStats(statsData);
    } catch (err) {
      console.error('Error fetching user badges:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch badges');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    fetchUserBadges();
  }, [fetchUserBadges]);

  const refetchBadges = useCallback(() => {
    fetchUserBadges();
  }, [fetchUserBadges]);

  return {
    badges,
    lockedBadges,
    stats,
    loading,
    error,
    refetchBadges,
  };
}
