'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  HeartHandshake,
  Loader2,
  Medal,
  Target,
  Trophy,
  Users,
  Utensils,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { API_BASE_URL } from '@/lib/config/api';
import { addDaysYMD, formatLocalYMD, getMondayYMD } from '@/lib/hooks/useWeeklyMenu';
import { formatYMDDisplay } from '@/lib/utils/timezone';
import { useUserBadges } from '@/lib/hooks/useUserBadges';
import { usePrimaryBadge } from '@/lib/hooks/usePrimaryBadge';
import { useCalorieProgressRefresh } from '@/lib/contexts/CalorieProgressContext';
import { PrimaryBadgeDisplay } from '@/components/profile/PrimaryBadgeDisplay';
import { BadgeSelectionModal } from '@/components/profile/BadgeSelectionModal';
import { ChallengeCheckInStatus } from '@/components/challenges/ChallengeCheckInStatus';
import { triggerBadgeCheck } from '@/components/common/BadgeUnlockWatcher';
import { isAutoTrackedChallenge } from '@/lib/utils/challengeRules';
import type {
  Challenge,
  ChallengeProgress,
  ChallengeRankingRow,
} from '@/lib/types/groupChallenges';

interface ActiveChallengeItem {
  groupId: number;
  groupName: string;
  challenge: Challenge;
  progress: ChallengeProgress | null;
  ranking: ChallengeRankingRow[];
}

interface UpcomingChallengeItem {
  groupId: number;
  groupName: string;
  challenge: Challenge;
}

interface GamificationHubProps {
  profileId: string;
  onOpenChallengePicker: () => void;
  sharedGroups?: Array<{ GroupID: number; name: string }>;
  sharedGroupsLoading?: boolean;
  compact?: boolean;
}

function getWeekDays(): Array<{ iso: string; label: string; isToday: boolean }> {
  const todayIso = formatLocalYMD(new Date());
  const mondayIso = getMondayYMD(new Date());
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return labels.map((label, idx) => {
    const iso = addDaysYMD(mondayIso, idx);
    return { iso, label, isToday: iso === todayIso };
  });
}

function daysUntilYMD(fromYmd: string, toYmd: string): number {
  const from = new Date(`${fromYmd}T00:00:00.000Z`).getTime();
  const to = new Date(`${toYmd}T00:00:00.000Z`).getTime();
  return Math.max(0, Math.round((to - from) / 86400000));
}

export function GamificationHub({
  profileId,
  onOpenChallengePicker,
  sharedGroups,
  sharedGroupsLoading = false,
}: GamificationHubProps) {
  const { badges, loading: loadingBadges } = useUserBadges(profileId);
  const { primaryBadge, refetch: refetchPrimaryBadge } = usePrimaryBadge(profileId);

  const [isBadgeModalOpen, setIsBadgeModalOpen] = useState(false);

  const [activeItems, setActiveItems] = useState<ActiveChallengeItem[]>([]);
  const [upcomingItems, setUpcomingItems] = useState<UpcomingChallengeItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedUpcomingIndex, setSelectedUpcomingIndex] = useState(0);
  const [loadingChallenges, setLoadingChallenges] = useState(true);
  const [markingToday, setMarkingToday] = useState(false);

  const loadChallenges = useCallback(async () => {
    if (!profileId || sharedGroupsLoading) return;
    try {
      setLoadingChallenges(true);
      let groups: Array<{ GroupID: number; name: string }> = [];
      if (sharedGroups !== undefined) {
        groups = sharedGroups;
      } else {
        const groupsRes = await fetch(`${API_BASE_URL}/groups/dashboard/${profileId}`);
        if (!groupsRes.ok) {
          setActiveItems([]);
          setUpcomingItems([]);
          return;
        }
        const data = await groupsRes.json();
        groups = Array.isArray(data) ? data : [];
      }
      if (groups.length === 0) {
        setActiveItems([]);
        setUpcomingItems([]);
        return;
      }

      const todayIso = formatLocalYMD(new Date());
      const collectedActive: ActiveChallengeItem[] = [];
      const collectedUpcoming: UpcomingChallengeItem[] = [];

      await Promise.all(
        groups.slice(0, 5).map(async (group) => {
          try {
            const chRes = await fetch(`${API_BASE_URL}/groups/${group.GroupID}/challenges`, {
              cache: 'no-store',
            });
            if (!chRes.ok) return;
            const challenges: Challenge[] = await chRes.json();
            if (!Array.isArray(challenges) || challenges.length === 0) return;

            const activeList = challenges.filter(
              (c) =>
                c.isActive &&
                c.startDate.slice(0, 10) <= todayIso &&
                c.endDate.slice(0, 10) >= todayIso
            );

            const upcomingList = challenges.filter(
              (c) => c.isActive && c.startDate.slice(0, 10) > todayIso
            );

            for (const challenge of upcomingList) {
              collectedUpcoming.push({
                groupId: group.GroupID,
                groupName: group.name,
                challenge,
              });
            }

            await Promise.all(
              activeList.map(async (challenge) => {
                const [progRes, rankRes] = await Promise.all([
                  fetch(
                    `${API_BASE_URL}/challenges/${challenge.ChallengeID}/progress/${profileId}?date=${encodeURIComponent(todayIso)}`,
                    { cache: 'no-store' }
                  ),
                  fetch(`${API_BASE_URL}/challenges/${challenge.ChallengeID}/ranking/${profileId}`, {
                    cache: 'no-store',
                  }),
                ]);

                const prog: ChallengeProgress | null = progRes.ok ? await progRes.json() : null;
                const rank: ChallengeRankingRow[] = rankRes.ok ? await rankRes.json() : [];

                collectedActive.push({
                  groupId: group.GroupID,
                  groupName: group.name,
                  challenge,
                  progress: prog,
                  ranking: Array.isArray(rank) ? rank : [],
                });
              })
            );
          } catch {
            // Skip group if its challenge endpoints fail
          }
        })
      );

      collectedUpcoming.sort((a, b) =>
        a.challenge.startDate.slice(0, 10).localeCompare(b.challenge.startDate.slice(0, 10))
      );

      setActiveItems(collectedActive);
      setUpcomingItems(collectedUpcoming);
      setSelectedIndex((prev) => (prev < collectedActive.length ? prev : 0));
      setSelectedUpcomingIndex((prev) => (prev < collectedUpcoming.length ? prev : 0));
    } catch {
      setActiveItems([]);
      setUpcomingItems([]);
    } finally {
      setLoadingChallenges(false);
    }
  }, [profileId, sharedGroups, sharedGroupsLoading]);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const handleMealLoggedRefresh = useCallback(() => {
    void loadChallenges();
  }, [loadChallenges]);
  useCalorieProgressRefresh(handleMealLoggedRefresh);

  const currentItem = activeItems[selectedIndex] ?? null;
  const currentUpcoming = upcomingItems[selectedUpcomingIndex] ?? null;
  const weekDays = useMemo(() => getWeekDays(), []);
  const todayIso = useMemo(() => formatLocalYMD(new Date()), []);

  const handleCheckInToday = async () => {
    if (
      !currentItem ||
      currentItem.progress?.todayCompleted ||
      markingToday ||
      isAutoTrackedChallenge(currentItem.challenge)
    ) {
      return;
    }
    const todayDate = formatLocalYMD(new Date());
    setMarkingToday(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/challenges/${currentItem.challenge.ChallengeID}/completions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileId, date: todayDate, completed: true }),
        }
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not save check-in');
      }
      toast.success('Streak extended!', {
        description: `Completed today: ${currentItem.challenge.name}`,
      });
      await loadChallenges();
      triggerBadgeCheck();
    } catch (err) {
      toast.error('Check-in failed', {
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setMarkingToday(false);
    }
  };

  const streak = currentItem?.progress?.streak ?? 0;
  const todayCompleted = currentItem?.progress?.todayCompleted ?? false;
  const completedDateSet = new Set(currentItem?.progress?.completedDates ?? []);

  const myRankIdx = currentItem?.ranking.findIndex((r) => r.profileId === profileId) ?? -1;
  const myRank = myRankIdx >= 0 ? myRankIdx + 1 : null;
  const leader = currentItem?.ranking[0] ?? null;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-border bg-card p-5 shadow-sm md:p-6">
      {/* Header bar */}
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-foreground sm:text-lg">
                Group Challenges
              </h2>
              {primaryBadge && (
                <button
                  type="button"
                  onClick={() => setIsBadgeModalOpen(true)}
                  title="Change equipped badge"
                  className="transition-opacity hover:opacity-80"
                >
                  <PrimaryBadgeDisplay profileId={profileId} showName size="sm" />
                </button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {currentItem
                ? 'Track your shared challenge streak and group progress.'
                : currentUpcoming
                  ? 'You have an upcoming group challenge scheduled.'
                  : 'Track shared healthy goals with your groups.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentItem ? (
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                todayCompleted
                  ? 'border-primary/40 bg-primary/15 text-primary'
                  : 'border-border bg-background text-foreground'
              }`}
            >
              <Flame
                className={`h-3.5 w-3.5 ${streak > 0 ? 'text-secondary' : 'text-muted-foreground'}`}
              />
              <span>
                {streak} {streak === 1 ? 'day' : 'days'} streak
              </span>
            </div>
          ) : currentUpcoming ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
              <Clock className="h-3.5 w-3.5" />
              {upcomingItems.length} upcoming
            </span>
          ) : null}

          <Link
            href="/protected/history"
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <Award className="h-3.5 w-3.5 text-primary" />
            <span>
              {loadingBadges ? '...' : `${badges.length} ${badges.length === 1 ? 'badge' : 'badges'}`}
            </span>
          </Link>
        </div>
      </div>

      {/* Main challenge body */}
      <div className="mt-4 flex flex-1 flex-col justify-between rounded-xl border border-border bg-background p-4 sm:p-5">
        {loadingChallenges ? (
          <div className="flex flex-1 items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Loading your group challenges...
          </div>
        ) : currentItem ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {(() => {
                  const pct = Math.min(100, Math.max(0, currentItem.progress?.percentage ?? 0));
                  const radius = 20;
                  const circumference = 2 * Math.PI * radius;
                  const dashOffset = circumference * (1 - pct / 100);
                  return (
                    <div
                      title={`${pct}% progress · Goal: ${currentItem.progress?.targetPercentage ?? currentItem.challenge.targetPercentage ?? 100}%`}
                      className="relative flex h-12 w-12 shrink-0 items-center justify-center"
                    >
                      <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
                        <circle
                          cx="24"
                          cy="24"
                          r={radius}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4"
                          className="text-muted/60"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r={radius}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={dashOffset}
                          className="text-primary transition-all duration-500"
                        />
                      </svg>
                      <span className="absolute text-[11px] font-bold text-foreground">
                        {pct}%
                      </span>
                    </div>
                  );
                })()}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Goal: {currentItem.progress?.targetPercentage ?? currentItem.challenge.targetPercentage ?? 100}% · {currentItem.groupName}
                  </p>
                  <h3 className="text-base font-bold text-foreground sm:text-lg">
                    {currentItem.challenge.name}
                  </h3>
                  {currentItem.challenge.description && (
                    <p className="text-xs text-muted-foreground">{currentItem.challenge.description}</p>
                  )}
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-primary">
                    {isAutoTrackedChallenge(currentItem.challenge) ? (
                      <>
                        <Utensils className="h-3.5 w-3.5 shrink-0" />
                        Log your meals to track whether you completed this challenge.
                      </>
                    ) : (
                      <>
                        <Flame className="h-3.5 w-3.5 shrink-0" />
                        Check in daily below to keep your streak going.
                      </>
                    )}
                  </p>
                </div>
              </div>

              {activeItems.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() =>
                      setSelectedIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length)
                    }
                    aria-label="Previous active challenge"
                    className="h-8 w-8 rounded-full border-border bg-card text-foreground hover:bg-muted"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-[3rem] text-center text-xs font-semibold text-muted-foreground">
                    {selectedIndex + 1} / {activeItems.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() =>
                      setSelectedIndex((prev) => (prev + 1) % activeItems.length)
                    }
                    aria-label="Next active challenge"
                    className="h-8 w-8 rounded-full border-border bg-card text-foreground hover:bg-muted"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            {/* 7-day weekly streak strip */}
            <div className="grid grid-cols-7 gap-2 rounded-xl border border-border bg-card p-3">
              {weekDays.map((day) => {
                const done = completedDateSet.has(day.iso);
                return (
                  <div key={day.iso} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`text-[11px] font-semibold ${
                        day.isToday ? 'text-primary' : 'text-muted-foreground'
                      }`}
                    >
                      {day.label}
                    </span>
                    <div
                      title={day.iso}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-bold transition-all ${
                        done
                          ? 'border-primary bg-primary text-primary-foreground'
                          : day.isToday
                            ? 'border-2 border-secondary bg-secondary/15 text-secondary'
                            : 'border-border bg-muted/60 text-muted-foreground'
                      }`}
                    >
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : day.isToday ? (
                        <Flame className="h-3.5 w-3.5" />
                      ) : (
                        '·'
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Personal + Teammates progress breakdown */}
            {(() => {
              const myCompleted = currentItem.progress?.completedDays ?? 0;
              const myTotal = currentItem.progress?.totalDays ?? 0;
              const myPct = currentItem.progress?.percentage ?? 0;
              const sortedRanking = [...currentItem.ranking].sort((a, b) => {
                if (b.percentage !== a.percentage) return b.percentage - a.percentage;
                if (b.completedDays !== a.completedDays) return b.completedDays - a.completedDays;
                return a.username.localeCompare(b.username);
              });
              const ranks: number[] = [];
              for (let i = 0; i < sortedRanking.length; i++) {
                if (i === 0) {
                  ranks.push(1);
                } else {
                  const prev = sortedRanking[i - 1];
                  const curr = sortedRanking[i];
                  const same =
                    curr.percentage === prev.percentage &&
                    curr.completedDays === prev.completedDays;
                  ranks.push(same ? ranks[i - 1] : i + 1);
                }
              }
              const teammates = sortedRanking
                .map((row, idx) => ({
                  ...row,
                  rank: ranks[idx],
                  tied: ranks.filter((r) => r === ranks[idx]).length > 1,
                }))
                .filter((row) => row.profileId !== profileId);

              return (
                <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                        <Target className="h-3.5 w-3.5 text-primary" />
                        Your progress
                      </span>
                      <span className="font-bold tabular-nums text-primary">
                        {myCompleted} / {myTotal} days ({myPct}%)
                      </span>
                    </div>
                    <Progress value={Math.min(100, myPct)} className="h-2" />
                  </div>

                  {teammates.length > 0 && (
                    <div className="space-y-2 border-t border-border/70 pt-2.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5" />
                          Teammates ({teammates.length})
                        </span>
                        <span>Completed</span>
                      </div>
                      <div className="max-h-36 space-y-2 overflow-y-auto pr-1">
                        {teammates.map((member) => (
                          <div key={member.profileId} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                                {member.rank === 1 && member.completedDays > 0 ? (
                                  <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                ) : member.rank === 2 && member.completedDays > 0 ? (
                                  <Medal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                ) : member.rank === 3 && member.completedDays > 0 ? (
                                  <Medal className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                                ) : (
                                  <span className="w-3.5 shrink-0 text-center text-[11px] text-muted-foreground">
                                    #{member.rank}
                                  </span>
                                )}
                                <span className="truncate">{member.username || 'Member'}</span>
                                {member.tied && member.rank <= 3 && member.completedDays > 0 && (
                                  <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                    Tied
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 tabular-nums text-muted-foreground">
                                {member.completedDays}/{member.totalDays}d ({member.percentage}%)
                              </span>
                            </div>
                            <Progress value={Math.min(100, member.percentage)} className="h-1.5" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Mini leaderboard + action */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Trophy className="h-4 w-4 shrink-0 text-secondary" />
                {myRank ? (
                  <span>
                    Ranked <strong className="text-foreground">#{myRank}</strong> of{' '}
                    {currentItem.ranking.length}
                    {myRank > 1 && leader
                      ? ` · ${Math.max(1, leader.percentage - (currentItem.progress?.percentage ?? 0))}% behind ${leader.username}`
                      : ' · Leading the group!'}
                  </span>
                ) : (
                  <span>
                    {currentItem.progress?.percentage ?? 0}% achieved · Goal:{' '}
                    {currentItem.progress?.targetPercentage ?? currentItem.challenge.targetPercentage ?? 100}%
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <ChallengeCheckInStatus
                  isAutoTracked={isAutoTrackedChallenge(currentItem.challenge)}
                  todayCompleted={todayCompleted}
                  onCheckIn={handleCheckInToday}
                  loading={markingToday}
                  actionLabel="Check in today"
                />
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="border-border bg-card text-foreground hover:bg-muted"
                >
                  <Link href={`/protected/groups/${currentItem.groupId}/challenges`}>
                    Details
                    <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>

            {upcomingItems.length > 0 && (
              <Link
                href={`/protected/groups/${upcomingItems[0].groupId}/challenges`}
                className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs text-sky-800 transition-colors hover:bg-sky-500/15 dark:text-sky-200"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Upcoming next: <strong>{upcomingItems[0].challenge.name}</strong> ({upcomingItems[0].groupName}) · Starts{' '}
                    {formatYMDDisplay(upcomingItems[0].challenge.startDate.slice(0, 10))}
                  </span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            )}
          </div>
        ) : currentUpcoming ? (
          <div className="flex flex-1 flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      <Clock className="h-3 w-3" />
                      Upcoming Challenge
                    </span>
                    <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {(() => {
                        const diff = daysUntilYMD(
                          todayIso,
                          currentUpcoming.challenge.startDate.slice(0, 10)
                        );
                        return diff === 1 ? 'Starts tomorrow' : `Starts in ${diff} days`;
                      })()}
                    </span>
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Goal: {currentUpcoming.challenge.targetPercentage ?? 100}% · {currentUpcoming.groupName}
                  </p>
                  <h3 className="text-lg font-bold text-foreground">
                    {currentUpcoming.challenge.name}
                  </h3>
                  {(currentUpcoming.challenge.description || currentUpcoming.challenge.ruleText) && (
                    <p className="text-xs text-muted-foreground">
                      {currentUpcoming.challenge.description || currentUpcoming.challenge.ruleText}
                    </p>
                  )}
                </div>

                {upcomingItems.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setSelectedUpcomingIndex(
                          (prev) => (prev - 1 + upcomingItems.length) % upcomingItems.length
                        )
                      }
                      aria-label="Previous upcoming challenge"
                      className="h-8 w-8 rounded-full border-border bg-card text-foreground hover:bg-muted"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="min-w-[3rem] text-center text-xs font-semibold text-muted-foreground">
                      {selectedUpcomingIndex + 1} / {upcomingItems.length}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setSelectedUpcomingIndex((prev) => (prev + 1) % upcomingItems.length)
                      }
                      aria-label="Next upcoming challenge"
                      className="h-8 w-8 rounded-full border-border bg-card text-foreground hover:bg-muted"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <CalendarDays className="h-3.5 w-3.5 text-primary" />
                  {formatYMDDisplay(currentUpcoming.challenge.startDate.slice(0, 10))} –{' '}
                  {formatYMDDisplay(currentUpcoming.challenge.endDate.slice(0, 10))}
                </span>
              </div>

              {currentUpcoming.challenge.pausedFoods &&
                currentUpcoming.challenge.pausedFoods.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <HeartHandshake className="h-3.5 w-3.5 text-primary" />
                      Taking a break from:
                    </span>
                    {currentUpcoming.challenge.pausedFoods.map((food) => (
                      <span
                        key={food}
                        className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200"
                      >
                        {food}
                      </span>
                    ))}
                  </div>
                )}

              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3.5 text-xs text-sky-900 dark:text-sky-200">
                Starts on{' '}
                <strong>
                  {formatYMDDisplay(currentUpcoming.challenge.startDate.slice(0, 10))}
                </strong>
                .{' '}
                {isAutoTrackedChallenge(currentUpcoming.challenge)
                  ? 'Meal tracking will begin automatically on the start date.'
                  : 'Daily check-ins will open automatically on the start date.'}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onOpenChallengePicker}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Explore all groups
              </Button>
              <Button
                asChild
                size="sm"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Link href={`/protected/groups/${currentUpcoming.groupId}/challenges`}>
                  View upcoming challenge
                  <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary/15 text-secondary">
              <Flame className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-foreground">No active or upcoming challenges</h3>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Join or create a group challenge (like “No Soda Week”) to track daily goals together
              and climb the group leaderboard.
            </p>
            <Button
              size="sm"
              onClick={onOpenChallengePicker}
              className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Trophy className="mr-1.5 h-4 w-4" />
              Explore group challenges
            </Button>
          </div>
        )}
      </div>

      <BadgeSelectionModal
        profileId={profileId}
        isOpen={isBadgeModalOpen}
        onClose={() => setIsBadgeModalOpen(false)}
        onSuccess={() => {
          void refetchPrimaryBadge();
          toast.success('Profile badge updated!');
        }}
      />
    </section>
  );
}
