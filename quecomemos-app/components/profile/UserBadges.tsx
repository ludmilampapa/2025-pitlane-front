'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Trophy, Calendar, Lock } from 'lucide-react';
import type { LockedBadgeData } from '@/lib/hooks/useUserBadges';

interface BadgeData {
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

interface UserBadgesProps {
  badges: BadgeData[];
  lockedBadges?: LockedBadgeData[];
  totalBadges?: number;
  loading?: boolean;
}

function getUnlockRequirement(badge: LockedBadgeData): string {
  if (badge.requirements && badge.requirements.trim()) {
    return badge.requirements.trim();
  }
  switch (badge.badgeType) {
    case 'group_creation':
      return 'Create at least 1 group.';
    case 'voting_participation':
      return 'Participate in at least 1 group voting session.';
    case 'voting_winner':
      return 'Win at least 1 group voting session with your meal proposal.';
    case 'meal_creation':
      return 'Create at least 1 meal recipe.';
    case 'challenge_completed':
      return 'Reach the completion goal of a group challenge.';
    default:
      return badge.description || 'Complete group activities to unlock this badge.';
  }
}

export function UserBadges({
  badges,
  lockedBadges = [],
  totalBadges,
  loading = false,
}: UserBadgesProps) {
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const effectiveTotal = Math.max(
    badges.length + lockedBadges.length,
    totalBadges ?? badges.length + lockedBadges.length
  );
  const fallbackLockedCount =
    lockedBadges.length > 0 ? 0 : Math.max(0, effectiveTotal - badges.length);
  const totalLockedCount = lockedBadges.length + fallbackLockedCount;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-500" />
            Badges
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (badges.length === 0 && totalLockedCount === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-500" />
            Badges
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Trophy className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">No badges yet</h3>
            <p className="text-muted-foreground">
              Start creating groups, voting, and sharing meals to earn your first badges!
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const getBadgeColor = (badgeType: string) => {
    switch (badgeType) {
      case 'group_creation':
        return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/40';
      case 'voting_participation':
        return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/40';
      case 'voting_winner':
        return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/40';
      case 'meal_creation':
        return 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/40';
      case 'challenge_completed':
        return 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/40';
      default:
        return 'bg-muted/50 text-foreground border-border';
    }
  };

  const formatBadgeType = (badgeType: string) => {
    switch (badgeType) {
      case 'group_creation':
        return 'Group Creator';
      case 'voting_participation':
        return 'Voter';
      case 'voting_winner':
        return 'Winner';
      case 'meal_creation':
        return 'Chef';
      case 'challenge_completed':
        return 'Challenge';
      default:
        return badgeType.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase());
    }
  };

  const getDefaultBadgeEmoji = (badgeType: string) => {
    switch (badgeType) {
      case 'group_creation':
        return '👥';
      case 'voting_participation':
        return '🗳️';
      case 'voting_winner':
        return '🏆';
      case 'meal_creation':
        return '👨‍🍳';
      default:
        return '🏅';
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-yellow-500" />
            Badges ({badges.length} / {effectiveTotal})
          </span>
          {totalLockedCount > 0 && (
            <span className="text-xs font-medium text-muted-foreground">
              {totalLockedCount} left to unlock
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {badges.map((badge) => (
            <div
              key={badge.BadgeID}
              className={`flex flex-col justify-between gap-3 overflow-hidden rounded-xl border-2 p-4 ${getBadgeColor(badge.badgeType)}`}
            >
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 flex-shrink-0">
                  {badge.iconUrl && badge.iconUrl.trim() !== '' && !failedImages[badge.BadgeID] ? (
                    <Image
                      src={badge.iconUrl}
                      alt={badge.name}
                      width={36}
                      height={36}
                      unoptimized
                      className="h-full w-full rounded-full border border-border bg-card p-0.5 object-contain"
                      onError={() => setFailedImages((prev) => ({ ...prev, [badge.BadgeID]: true }))}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-2xl">
                      {getDefaultBadgeEmoji(badge.badgeType)}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="mb-1 text-sm font-semibold leading-snug">
                    {badge.name}
                  </h3>
                  <p className="text-xs leading-relaxed opacity-90">
                    {badge.description}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/15 pt-2.5">
                <Badge
                  variant="outline"
                  className="whitespace-nowrap border-current/30 bg-background/50 text-xs text-current"
                >
                  {formatBadgeType(badge.badgeType)}
                </Badge>
                <div className="flex items-center gap-1 whitespace-nowrap text-xs opacity-80">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  {new Date(badge.earnedAt).toLocaleDateString('en-US', {
                    timeZone: 'America/Argentina/Buenos_Aires',
                    day: 'numeric',
                    month: 'short',
                  })}
                </div>
              </div>
            </div>
          ))}

          {lockedBadges.map((locked) => (
            <div
              key={`locked-${locked.BadgeID}`}
              className="flex flex-col justify-between gap-3 overflow-hidden rounded-xl border-2 border-dashed border-border bg-muted/35 p-4 text-muted-foreground"
            >
              <div className="flex items-start gap-3">
                <div
                  title="Unlock this badge to reveal its image"
                  aria-label="Hidden badge image"
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-muted text-muted-foreground"
                >
                  <Lock className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="mb-1 text-sm font-semibold leading-snug text-foreground/85">
                    {locked.name}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-foreground/75">How to unlock: </span>
                    {getUnlockRequirement(locked)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <Badge variant="outline" className="whitespace-nowrap text-xs text-muted-foreground">
                  Locked · {formatBadgeType(locked.badgeType)}
                </Badge>
                <span className="whitespace-nowrap text-xs text-muted-foreground/80">
                  Image hidden
                </span>
              </div>
            </div>
          ))}

          {Array.from({ length: fallbackLockedCount }).map((_, idx) => (
            <div
              key={`locked-badge-${idx}`}
              className="flex flex-col justify-between gap-3 overflow-hidden rounded-xl border-2 border-dashed border-border bg-muted/35 p-4 text-muted-foreground"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-muted text-muted-foreground">
                  <Lock className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="mb-1 text-sm font-semibold leading-snug text-foreground/80">
                    Locked Badge
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Keep playing, voting, creating meals, and completing group challenges to unlock this badge.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <Badge variant="outline" className="whitespace-nowrap text-xs text-muted-foreground">
                  Locked
                </Badge>
                <span className="whitespace-nowrap text-xs text-muted-foreground/80">
                  Image hidden
                </span>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
