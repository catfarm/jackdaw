import {Check, Clock, ScrollText} from 'lucide-react';
import {useMemo} from 'react';
import type {
  GuildWeeklyQuestCategory,
  GuildWeeklyQuestsState,
  SeriesBountiesState,
  SeriesBountyMilestone,
} from '../../shared/types';

interface QuestsTabProps {
  weeklyQuests: GuildWeeklyQuestsState | null;
  seriesBounties: SeriesBountiesState | null;
  loading: boolean;
  claimingId: string | null;
  onClaimWeeklyQuest: (questId: string) => Promise<void>;
  onClaimSeriesBounty: (seriesName: string, milestone: SeriesBountyMilestone) => Promise<void>;
}

const CATEGORY_LABEL: Record<GuildWeeklyQuestCategory, string> = {
  time: 'Reading Time',
  pages: 'Pages & Completion',
  consistency: 'Consistency',
  variety: 'Variety & Rhythm',
};

function formatRewardLine(xp: number, coins: number, petXp: number): string {
  const parts = [`+${xp} XP`, `+${coins} Coins`];
  if (petXp > 0) parts.push(`+${petXp} Pet XP`);
  return parts.join(' · ');
}

function formatWeekRange(startSec: number, endSec: number): string {
  const start = new Date(startSec * 1000);
  const end = new Date((endSec - 1) * 1000);
  const fmt = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'});
  return `${fmt.format(start)} – ${fmt.format(end)}`;
}

export function QuestsTab({
  weeklyQuests,
  seriesBounties,
  loading,
  claimingId,
  onClaimWeeklyQuest,
  onClaimSeriesBounty,
}: QuestsTabProps) {
  const {readySeriesBounties, upcomingSeriesBounties} = useMemo(() => {
    const ready: Array<{seriesKey: string; seriesName: string; milestone: SeriesBountyMilestone}> = [];
    const upcoming: Array<{seriesKey: string; seriesName: string; milestone: SeriesBountyMilestone}> = [];

    for (const s of seriesBounties?.series || []) {
      if (!s.bountiesUnlocked) continue;
      for (const m of s.milestones) {
        if (m.claimed) continue;
        if (m.eligible) {
          ready.push({seriesKey: s.seriesKey, seriesName: s.seriesName, milestone: m});
        } else {
          upcoming.push({seriesKey: s.seriesKey, seriesName: s.seriesName, milestone: m});
        }
      }
    }

    // Prioritize finisher & halfway milestones alongside next-up volume bounties
    upcoming.sort((a, b) => {
      const aPct = a.milestone.current / Math.max(1, a.milestone.target);
      const bPct = b.milestone.current / Math.max(1, b.milestone.target);
      if (aPct !== bPct) return bPct - aPct;
      if (a.milestone.kind !== b.milestone.kind) {
        const order = {halfway: 0, complete: 1, volume: 2};
        return order[a.milestone.kind] - order[b.milestone.kind];
      }
      return a.seriesName.localeCompare(b.seriesName);
    });

    return {
      readySeriesBounties: ready,
      upcomingSeriesBounties: upcoming.slice(0, 6),
    };
  }, [seriesBounties]);

  if (loading && !weeklyQuests) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Array.from({length: 4}).map((_, idx) => (
          <div
            key={idx}
            className="h-36 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)]"
          />
        ))}
      </div>
    );
  }

  if (!weeklyQuests) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-8 text-center text-sm text-[var(--muted)]">
        <ScrollText className="mx-auto h-6 w-6 mb-2 text-[var(--muted)]" aria-hidden="true" />
        Unable to load weekly quests right now.
      </div>
    );
  }

  const sweep = weeklyQuests.sweepBonus;
  const sweepPct = Math.min(100, Math.round((sweep.current / Math.max(1, sweep.target)) * 100));

  return (
    <div className="space-y-8">
      {/* Section 1: Weekly Quests */}
      <section aria-label="Weekly Reading Quests" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              Weekly Quests
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
              {formatWeekRange(weeklyQuests.weekStart, weeklyQuests.weekEnd)} ·{' '}
              {weeklyQuests.completedCount} / {weeklyQuests.quests.length} completed
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] tabular-nums whitespace-nowrap shrink-0">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Resets in {weeklyQuests.daysRemaining}{' '}
            {weeklyQuests.daysRemaining === 1 ? 'day' : 'days'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {weeklyQuests.quests.map((quest) => {
            const pct = Math.min(100, Math.round((quest.current / Math.max(1, quest.target)) * 100));
            const claimKey = `wk:${quest.id}`;
            const isClaimable = quest.eligible && !quest.claimed;

            return (
              <article
                key={quest.id}
                className={`flex flex-col justify-between gap-4 rounded-lg border p-5 transition-colors ${
                  isClaimable
                    ? 'border-amber-600/50 dark:border-amber-400/50 bg-[var(--surface-elevated)]'
                    : quest.claimed
                    ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                    : 'border-[var(--border)] bg-[var(--surface-elevated)]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[var(--muted)]">
                        {CATEGORY_LABEL[quest.category]}
                      </p>
                      <h3 className="mt-0.5 text-sm font-semibold text-[var(--foreground)]">
                        {quest.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--muted)] leading-relaxed">
                        {quest.description}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs tabular-nums whitespace-nowrap shrink-0 ${
                        quest.claimed
                          ? 'font-semibold text-[var(--primary-text)]'
                          : isClaimable
                          ? 'font-semibold text-amber-700 dark:text-amber-400'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {quest.claimed
                        ? 'Claimed'
                        : isClaimable
                        ? 'Ready'
                        : `${quest.current} / ${quest.target} ${quest.unit}`}
                    </span>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                      style={{width: `${pct}%`}}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                  <span className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                    {formatRewardLine(quest.xpReward, quest.coinsReward, quest.petXpReward)}
                  </span>

                  {quest.claimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary-text)] whitespace-nowrap shrink-0">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Claimed
                    </span>
                  ) : isClaimable ? (
                    <button
                      type="button"
                      disabled={claimingId === claimKey}
                      onClick={() => onClaimWeeklyQuest(quest.id)}
                      className="rounded-md bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {claimingId === claimKey ? 'Claiming...' : 'Claim'}
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                      {pct}%
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Weekly Sweep Bonus Chest */}
        <div
          className={`flex flex-col gap-4 rounded-lg border p-5 sm:flex-row sm:items-center sm:justify-between ${
            sweep.eligible && !sweep.claimed
              ? 'border-amber-600/50 dark:border-amber-400/50 bg-[var(--surface-elevated)]'
              : sweep.claimed
              ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
              : 'border-[var(--border)] bg-[var(--surface-elevated)]'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--foreground)]">{sweep.title}</h3>
              <p className="mt-0.5 text-xs text-[var(--muted)]">{sweep.description}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-[var(--surface)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                  style={{width: `${sweepPct}%`}}
                />
              </div>
              <span className="font-mono text-xs text-[var(--muted)] tabular-nums whitespace-nowrap shrink-0">
                {sweep.current} / {sweep.target}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
              Bonus reward: {formatRewardLine(sweep.xpReward, sweep.coinsReward, sweep.petXpReward)}
            </p>
          </div>

          <div className="shrink-0">
            {sweep.claimed ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary-text)] whitespace-nowrap">
                <Check className="h-4 w-4" aria-hidden="true" />
                Bonus Claimed
              </span>
            ) : sweep.eligible ? (
              <button
                type="button"
                disabled={claimingId === `wk:${sweep.id}`}
                onClick={() => onClaimWeeklyQuest(sweep.id)}
                className="rounded-md bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {claimingId === `wk:${sweep.id}` ? 'Claiming...' : 'Claim Bonus'}
              </button>
            ) : (
              <span className="text-xs font-medium text-[var(--muted)] whitespace-nowrap tabular-nums">
                {sweep.target - sweep.current} remaining
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Active Series Reading Bounties */}
      <section aria-label="Series Reading Bounties" className="space-y-4 border-t border-[var(--border)] pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-medium text-[var(--foreground)]">
              Series Reading Bounties
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Synced with your Library Stacked Series view. Complete installments to claim XP and Coins.
            </p>
          </div>
          {readySeriesBounties.length > 0 && (
            <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums whitespace-nowrap">
              {readySeriesBounties.length} ready to claim
            </span>
          )}
        </div>

        {readySeriesBounties.length === 0 && upcomingSeriesBounties.length === 0 ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-6 text-sm text-[var(--muted)]">
            No active series bounties yet. Add a series name to 2 or more books in your Library to
            unlock ongoing series bounties.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {[...readySeriesBounties, ...upcomingSeriesBounties].map((entry) => {
              const {seriesKey, seriesName, milestone} = entry;
              const isClaimable = milestone.eligible && !milestone.claimed;
              const pct = Math.min(
                100,
                Math.round((milestone.current / Math.max(1, milestone.target)) * 100)
              );
              const claimKey = `sb:${seriesKey}:${milestone.key}`;

              return (
                <div
                  key={`${seriesKey}:${milestone.key}`}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-medium text-[var(--muted)]">
                      {seriesName} ·{' '}
                      {milestone.kind === 'complete'
                        ? 'Series Finisher'
                        : milestone.kind === 'halfway'
                        ? 'Halfway Milestone'
                        : 'Volume Bounty'}
                    </p>
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      {milestone.title}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
                      {formatRewardLine(
                        milestone.xpReward,
                        milestone.coinsReward,
                        milestone.petXpReward
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {!isClaimable && (
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface)]">
                          <div
                            className="h-full rounded-full bg-[var(--primary)]"
                            style={{width: `${pct}%`}}
                          />
                        </div>
                        <span className="font-mono text-xs text-[var(--muted)] tabular-nums whitespace-nowrap">
                          {milestone.current} / {milestone.target}
                        </span>
                      </div>
                    )}

                    {isClaimable && (
                      <button
                        type="button"
                        disabled={claimingId === claimKey}
                        onClick={() => onClaimSeriesBounty(seriesName, milestone)}
                        className="rounded-md bg-[var(--primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {claimingId === claimKey ? 'Claiming...' : 'Claim Bounty'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
