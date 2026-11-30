'use client';

import { Crown, Trophy } from 'lucide-react';
import type { ChallengeRankingRow } from '@/lib/types/groupChallenges';

interface ChallengeRaceTrackProps {
  ranking: ChallengeRankingRow[];
  currentProfileId?: string;
  totalDays: number;
  targetPercentage?: number;
  myCompletedDays?: number;
  myPercentage?: number;
  compact?: boolean;
}

interface PositionedRunner {
  profileId: string;
  label: string;
  initials: string;
  isMe: boolean;
  completedDays: number;
  totalDays: number;
  percentage: number;
  rank: number;
  tied: boolean;
  pos: number;
  side: 'top' | 'bottom';
  palette: {
    ring: string;
    bg: string;
    text: string;
    dot: string;
    pointer: string;
  };
}

const TEAMMATE_PALETTES = [
  {
    ring: 'border-amber-500',
    bg: 'bg-amber-500/15',
    text: 'text-amber-800 dark:text-amber-200',
    dot: 'bg-amber-500',
    pointer: 'border-t-amber-500 border-b-amber-500',
  },
  {
    ring: 'border-sky-500',
    bg: 'bg-sky-500/15',
    text: 'text-sky-800 dark:text-sky-200',
    dot: 'bg-sky-500',
    pointer: 'border-t-sky-500 border-b-sky-500',
  },
  {
    ring: 'border-purple-500',
    bg: 'bg-purple-500/15',
    text: 'text-purple-800 dark:text-purple-200',
    dot: 'bg-purple-500',
    pointer: 'border-t-purple-500 border-b-purple-500',
  },
  {
    ring: 'border-rose-500',
    bg: 'bg-rose-500/15',
    text: 'text-rose-800 dark:text-rose-200',
    dot: 'bg-rose-500',
    pointer: 'border-t-rose-500 border-b-rose-500',
  },
];

const ME_PALETTE = {
  ring: 'border-primary',
  bg: 'bg-primary/20',
  text: 'text-primary',
  dot: 'bg-primary',
  pointer: 'border-t-primary border-b-primary',
};

function getInitials(name: string): string {
  const cleaned = (name || 'M').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * Maps linear completion ratio [0..1] onto readable track percentage [6..94]
 * using a gentle power curve so early days of long challenges (e.g. Day 5 / 93)
 * stay visually distinct instead of stacking on top of the start edge.
 */
function mapRatioToTrackPct(ratio: number): number {
  const clamped = Math.min(1, Math.max(0, ratio));
  if (clamped <= 0) return 6;
  if (clamped >= 1) return 94;
  return 8 + Math.pow(clamped, 0.58) * 84;
}

function resolveSameSideCollisions(items: PositionedRunner[], minGap = 20): void {
  items.sort((a, b) => a.pos - b.pos);
  for (let i = 1; i < items.length; i++) {
    if (items[i].pos - items[i - 1].pos < minGap) {
      items[i].pos = Math.min(90, items[i - 1].pos + minGap);
    }
  }
  for (let i = items.length - 2; i >= 0; i--) {
    if (items[i + 1].pos - items[i].pos < minGap) {
      items[i].pos = Math.max(8, items[i + 1].pos - minGap);
    }
  }
}

function CheckeredFlagIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 3v18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <rect x="6" y="4" width="14" height="10" rx="1.5" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.2" />
      <rect x="6.5" y="4.5" width="3.2" height="3" fill="currentColor" />
      <rect x="12.9" y="4.5" width="3.2" height="3" fill="currentColor" />
      <rect x="9.7" y="7.5" width="3.2" height="3" fill="currentColor" />
      <rect x="16.1" y="7.5" width="3.2" height="3" fill="currentColor" />
      <rect x="6.5" y="10.5" width="3.2" height="3" fill="currentColor" />
      <rect x="12.9" y="10.5" width="3.2" height="3" fill="currentColor" />
    </svg>
  );
}

export function ChallengeRaceTrack({
  ranking,
  currentProfileId,
  totalDays,
  targetPercentage = 100,
  myCompletedDays = 0,
  myPercentage = 0,
  compact = false,
}: ChallengeRaceTrackProps) {
  const safeTotalDays = Math.max(1, totalDays || ranking[0]?.totalDays || 1);

  const rawRows: ChallengeRankingRow[] =
    ranking.length > 0
      ? ranking
      : currentProfileId
        ? [
            {
              profileId: currentProfileId,
              username: 'You',
              completedDays: myCompletedDays,
              totalDays: safeTotalDays,
              percentage: myPercentage,
            },
          ]
        : [];

  const sorted = [...rawRows].sort((a, b) => {
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (b.completedDays !== a.completedDays) return b.completedDays - a.completedDays;
    if (a.profileId === currentProfileId) return -1;
    if (b.profileId === currentProfileId) return 1;
    return (a.username || '').localeCompare(b.username || '');
  });

  const ranks: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      ranks.push(1);
    } else {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const same =
        curr.percentage === prev.percentage && curr.completedDays === prev.completedDays;
      ranks.push(same ? ranks[i - 1] : i + 1);
    }
  }

  const rankedAll = sorted.map((row, idx) => ({
    row,
    rank: ranks[idx],
    tied: ranks.filter((r) => r === ranks[idx]).length > 1,
    isMe: Boolean(currentProfileId && row.profileId === currentProfileId),
  }));

  // Guarantee current user is always visible on the track (max 5 pins to stay crisp)
  let trackSubset = rankedAll.slice(0, 5);
  const myEntry = rankedAll.find((r) => r.isMe);
  if (myEntry && !trackSubset.some((r) => r.isMe)) {
    trackSubset = [...trackSubset.slice(0, 4), myEntry];
  }

  let teammateColorIdx = 0;
  const runners: PositionedRunner[] = trackSubset.map((entry) => {
    const palette = entry.isMe
      ? ME_PALETTE
      : TEAMMATE_PALETTES[teammateColorIdx++ % TEAMMATE_PALETTES.length];
    const ratio = entry.row.completedDays / Math.max(1, entry.row.totalDays || safeTotalDays);
    return {
      profileId: entry.row.profileId,
      label: entry.isMe ? 'You' : entry.row.username || 'Member',
      initials: getInitials(entry.row.username || 'You'),
      isMe: entry.isMe,
      completedDays: entry.row.completedDays,
      totalDays: entry.row.totalDays || safeTotalDays,
      percentage: entry.row.percentage,
      rank: entry.rank,
      tied: entry.tied,
      pos: mapRatioToTrackPct(ratio),
      side: 'top',
      palette,
    };
  });

  // Sort by position to alternate top/bottom cleanly so adjacent markers never collide
  const byPos = [...runners].sort((a, b) => {
    if (a.pos !== b.pos) return a.pos - b.pos;
    return a.isMe ? -1 : b.isMe ? 1 : 0;
  });

  // Place "You" on top whenever possible, alternating others around it
  const myPosIndex = byPos.findIndex((r) => r.isMe);
  byPos.forEach((runner, idx) => {
    if (myPosIndex >= 0) {
      runner.side = (idx - myPosIndex) % 2 === 0 ? 'top' : 'bottom';
    } else {
      runner.side = idx % 2 === 0 ? 'top' : 'bottom';
    }
  });

  const topRunners = byPos.filter((r) => r.side === 'top');
  const bottomRunners = byPos.filter((r) => r.side === 'bottom');
  resolveSameSideCollisions(topRunners, compact ? 24 : 20);
  resolveSameSideCollisions(bottomRunners, compact ? 24 : 20);

  const leaderRunner = runners[0] ?? null;
  const leaderVisualPct =
    runners.reduce((max, r) => (r.completedDays > 0 ? Math.max(max, r.pos) : max), 0) || 6;

  const groupCompleted = rawRows.reduce((sum, r) => sum + r.completedDays, 0);
  const groupTotal = Math.max(1, rawRows.reduce((sum, r) => sum + (r.totalDays || safeTotalDays), 0));
  const groupPct = Math.min(100, Math.round((groupCompleted * 100) / groupTotal));

  const showGoalTick = targetPercentage < 100;
  const goalTickPct = mapRatioToTrackPct(targetPercentage / 100);
  const hasLeftBottomRunner = bottomRunners.some((r) => r.pos < 22);
  const hasRightBottomRunner = bottomRunners.some((r) => r.pos > 78);
  const hasLeftTopRunner = topRunners.some((r) => r.pos < 22);
  const hasRightTopRunner = topRunners.some((r) => r.pos > 78);

  const myStatusLine = myEntry
    ? myEntry.rank === 1 && myEntry.tied && myEntry.row.completedDays > 0
      ? 'Tied for 1st place'
      : myEntry.rank === 1 && myEntry.row.completedDays > 0
        ? "You're in 1st place!"
        : myEntry.row.completedDays === 0
          ? 'At the starting line'
          : `You're in ${formatOrdinal(myEntry.rank)} place`
    : `${rawRows.length} participant${rawRows.length === 1 ? '' : 's'}`;

  const computeBubbleAnchor = (pos: number) => {
    if (pos <= 16) return 15;
    if (pos >= 84) return 85;
    return 50;
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
      {/* Race Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-foreground sm:text-base">
            Live Race · {safeTotalDays}-day challenge
          </h4>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>{myStatusLine}</span>
          </p>
        </div>

        <div className="min-w-[140px] space-y-1 text-right">
          <p className="text-[11px] font-semibold tabular-nums text-muted-foreground">
            Group total:{' '}
            <span className="text-foreground">
              {groupCompleted}/{groupTotal}d ({groupPct}%)
            </span>
          </p>
          <div className="ml-auto h-1.5 w-36 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${Math.max(groupPct > 0 ? 4 : 0, groupPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Visual Track */}
      <div className="mt-3 select-none px-1">
        {/* Top Runners Lane */}
        <div className="relative h-[74px]">
          {hasLeftBottomRunner && !hasLeftTopRunner && (
            <div className="absolute bottom-1 left-0 text-[10px] font-medium text-muted-foreground">
              Day 1 (Start)
            </div>
          )}
          {hasRightBottomRunner && !hasRightTopRunner && (
            <div className="absolute bottom-1 right-6 text-right text-[10px] font-medium text-muted-foreground">
              Day {safeTotalDays} (Goal)
            </div>
          )}
          {topRunners.map((runner) => {
            const anchor = computeBubbleAnchor(runner.pos);
            const isLeader = runner.rank === 1 && runner.completedDays > 0;
            return (
              <div
                key={runner.profileId}
                className="pointer-events-none absolute bottom-0"
                style={{ left: `${runner.pos}%` }}
              >
                {/* Name + days speech bubble */}
                <div
                  className={`mb-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-semibold shadow-xs ${
                    runner.isMe
                      ? 'bg-foreground text-background'
                      : 'border border-border bg-background text-foreground'
                  }`}
                  style={{ transform: `translateX(-${anchor}%)` }}
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="max-w-[92px] truncate">{runner.label}</span>
                    <span className="opacity-80">({runner.completedDays}d)</span>
                    {isLeader && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                  </span>
                </div>
                {/* Circular avatar pin */}
                <div
                  className="flex flex-col items-center"
                  style={{ transform: 'translateX(-50%)' }}
                >
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-[2.5px] bg-card text-[11px] font-bold shadow-xs ${runner.palette.ring} ${runner.palette.text}`}
                  >
                    <span
                      className={`flex h-full w-full items-center justify-center rounded-full ${runner.palette.bg}`}
                    >
                      {runner.initials}
                    </span>
                  </div>
                  <span
                    className={`-mt-0.5 h-0 w-0 border-x-[4px] border-t-[5px] border-x-transparent ${runner.palette.pointer.split(' ')[0]}`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Track Rail */}
        <div className="relative my-1 flex h-4 items-center">
          <div className="h-2 w-full rounded-full bg-muted" />
          <div
            className="absolute left-0 h-2 rounded-full bg-primary/80 transition-all duration-500"
            style={{ width: `${leaderVisualPct}%` }}
          />

          {showGoalTick && (
            <div
              title={`Target goal: ${targetPercentage}%`}
              className="absolute top-0 bottom-0 w-0.5 bg-foreground/45"
              style={{ left: `${goalTickPct}%` }}
            />
          )}

          {/* Runner dots directly on rail */}
          {byPos.map((runner) => (
            <span
              key={`dot-${runner.profileId}`}
              title={`${runner.label}: ${runner.completedDays}/${runner.totalDays} days (${runner.percentage}%)`}
              className={`absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-card shadow-xs transition-all duration-500 ${runner.palette.dot}`}
              style={{ left: `${runner.pos}%` }}
            />
          ))}

          {/* Checkered Finish Flag */}
          <div
            title={`Finish · Day ${safeTotalDays} (Goal: ${targetPercentage}%)`}
            className="absolute -right-1 -top-4 text-foreground/85"
          >
            <CheckeredFlagIcon className="h-5 w-5" />
          </div>
        </div>

        {/* Bottom Lane: axis labels + bottom runners sharing exact rail alignment */}
        <div
          className={`relative ${bottomRunners.length > 0 ? 'h-[76px]' : 'h-8'}`}
        >
          {(!hasLeftBottomRunner || hasLeftTopRunner) && (
            <div className="absolute left-0 top-1 text-[11px] leading-tight text-muted-foreground">
              <p className="font-semibold text-foreground/85">Day 1</p>
              <p className="text-[10px]">Start</p>
            </div>
          )}

          {leaderRunner &&
            leaderRunner.completedDays > 1 &&
            leaderRunner.completedDays < safeTotalDays &&
            bottomRunners.length === 0 &&
            leaderRunner.pos >= 22 &&
            leaderRunner.pos <= 78 && (
              <div
                className="absolute top-1 -translate-x-1/2 text-center text-[11px] leading-tight"
                style={{ left: `${leaderRunner.pos}%` }}
              >
                <p className="font-semibold text-foreground">Day {leaderRunner.completedDays}</p>
              </div>
            )}

          {(!hasRightBottomRunner || hasRightTopRunner) && (
            <div className="absolute right-0 top-1 text-right text-[11px] leading-tight text-muted-foreground">
              <p className="font-semibold text-foreground/85">Day {safeTotalDays}</p>
              <p className="text-[10px]">Goal ({targetPercentage}%)</p>
            </div>
          )}

          {bottomRunners.map((runner) => {
            const anchor = computeBubbleAnchor(runner.pos);
            const isLeader = runner.rank === 1 && runner.completedDays > 0;
            return (
              <div
                key={runner.profileId}
                className="pointer-events-none absolute top-0"
                style={{ left: `${runner.pos}%` }}
              >
                {/* Upward pointer + circular avatar pin */}
                <div
                  className="flex flex-col items-center"
                  style={{ transform: 'translateX(-50%)' }}
                >
                  <span
                    className={`-mb-0.5 h-0 w-0 border-x-[4px] border-b-[5px] border-x-transparent ${runner.palette.pointer.split(' ')[1]}`}
                  />
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border-[2.5px] bg-card text-[11px] font-bold shadow-xs ${runner.palette.ring} ${runner.palette.text}`}
                  >
                    <span
                      className={`flex h-full w-full items-center justify-center rounded-full ${runner.palette.bg}`}
                    >
                      {runner.initials}
                    </span>
                  </div>
                </div>
                {/* Speech bubble below pin */}
                <div
                  className={`mt-1 whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-semibold shadow-xs ${
                    runner.isMe
                      ? 'bg-foreground text-background'
                      : 'border border-border bg-background text-foreground'
                  }`}
                  style={{ transform: `translateX(-${anchor}%)` }}
                >
                  <span className="inline-flex items-center gap-1">
                    <span className="max-w-[92px] truncate">{runner.label}</span>
                    <span className="opacity-80">({runner.completedDays}d)</span>
                    {isLeader && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Standings Strip */}
      {rankedAll.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
          {rankedAll.slice(0, 4).map((entry, idx) => (
            <span key={entry.row.profileId} className="inline-flex items-center gap-1">
              {idx > 0 && <span className="opacity-45">·</span>}
              <strong className={entry.isMe ? 'text-primary' : 'text-foreground'}>
                {formatOrdinal(entry.rank)}
              </strong>{' '}
              <span className={entry.isMe ? 'font-semibold text-foreground' : ''}>
                {entry.isMe ? 'You' : entry.row.username || 'Member'}
              </span>{' '}
              <span className="tabular-nums opacity-80">({entry.row.completedDays}d)</span>
              {entry.tied && entry.row.completedDays > 0 && (
                <span className="rounded bg-muted px-1 text-[10px] font-semibold">Tied</span>
              )}
            </span>
          ))}
          {rankedAll.length > 4 && (
            <span className="text-[11px] text-muted-foreground">
              +{rankedAll.length - 4} more
            </span>
          )}
        </div>
      )}
    </div>
  );
}
