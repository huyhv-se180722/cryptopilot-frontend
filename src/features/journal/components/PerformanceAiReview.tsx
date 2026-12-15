import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { hashKey } from '@tanstack/react-query';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useCopy, useLocale } from '../../../hooks/use-copy';
import { useFeature } from '../../../hooks/use-entitlement';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import type {
  PerformanceFilter,
  PerformanceReview,
  PerformanceReviewPoint,
} from '../../../types/domain';
import { formatInstantLocal } from '../../../utils/instant-format';
import {
  usePerformanceReview,
  useWritePerformanceReview,
} from '../hooks/use-performance';
import { figureName } from '../review-figures';
import { PerformanceLock } from './PerformanceLock';

const card = 'rounded-xl border border-line bg-surface p-4';

function Points({
  title,
  points,
  ordered = false,
}: {
  title: string;
  points: readonly PerformanceReviewPoint[];
  ordered?: boolean;
}) {
  const p = useCopy().performance;
  if (points.length === 0) return null;
  const List = ordered ? 'ol' : 'ul';
  return (
    <section aria-label={title} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-semibold text-fg-2">{title}</h3>
      <List
        className={
          'flex flex-col gap-2 pl-5 text-sm text-fg ' +
          (ordered ? 'list-decimal' : 'list-disc')
        }
      >
        {points.map((point, index) => (
          <li key={index}>
            <p>{point.text}</p>
            <p className="mt-0.5 flex flex-wrap gap-1 text-xs text-muted-x">
              <span>{p.reviewEvidence}</span>
              {point.evidence.map((code) => (
                <span
                  key={code}
                  title={code}
                  className="rounded bg-surface-alt px-1.5"
                >
                  {figureName(code, p.reviewFigures)}
                </span>
              ))}
            </p>
          </li>
        ))}
      </List>
    </section>
  );
}

function Review({
  review,
  rewrite,
}: {
  review: PerformanceReview;
  rewrite: ReactNode;
}) {
  const p = useCopy().performance;
  return (
    <div className="flex flex-col gap-4">
      {review.stale && (
        <div
          role="status"
          className="flex flex-col items-start gap-2 rounded-lg border border-line bg-surface-alt p-3"
        >
          <p className="text-xs text-fg-2">
            {review.trades === review.currentTrades
              ? p.reviewStaleFigures
              : formatCopy(p.reviewStale, {
                  trades: review.trades,
                  current: review.currentTrades,
                })}
          </p>
          {rewrite}
        </div>
      )}
      <p className="text-sm text-fg">{review.summary}</p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Points title={p.reviewStrengths} points={review.strengths} />
        <Points title={p.reviewWeaknesses} points={review.weaknesses} />
      </div>
      <Points title={p.reviewActions} points={review.actions} ordered />
      <p className="text-xs text-muted-x">
        {formatCopy(review.cached ? p.reviewCached : p.reviewWritten, {
          at: formatInstantLocal(review.createdAt),
          trades: review.trades,
        })}
      </p>
      {review.disclaimer && (
        <p className="border-t border-line pt-2 text-xs italic text-muted">
          {review.disclaimer}
        </p>
      )}
    </div>
  );
}

/**
 * The AI review of the figures above (D-169 (5), D-173): PREMIUM only. A review
 * already written from these figures is shown free, in either language, since
 * one review is written in both; a review of these filters whose figures have
 * changed is shown marked stale, with a button to write it again. Otherwise the
 * Trader asks for one, which uses one AI question of the day. Behaviour and risk only,
 * each point naming the figures it rests on; "ask more" opens the My trading
 * chat, which carries the performance summary.
 */
export function PerformanceAiReviewCard({
  filter,
}: {
  filter: PerformanceFilter;
}) {
  const copy = useCopy();
  const p = copy.performance;
  const language = useLocale() === 'en' ? 'en' : 'vi';
  const access = useFeature('AI_PERFORMANCE_CONTEXT');
  const stored = usePerformanceReview(filter, language, access !== 'locked');
  const write = useWritePerformanceReview();
  // A failure belongs to the filters it was asked for, not to the next ones.
  const writtenForThese =
    write.variables !== undefined &&
    hashKey([write.variables.filter, write.variables.language]) ===
      hashKey([filter, language]);

  if (access === 'locked') {
    return <PerformanceLock title={p.reviewTitle} tier="PREMIUM" />;
  }
  const review = stored.data ?? null;
  const writeButton = (label: string) => (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        size="sm"
        disabled={write.isPending}
        onClick={() => write.mutate({ filter, language })}
      >
        <Sparkles size={13} aria-hidden="true" />
        {write.isPending ? p.reviewWriting : label}
      </Button>
      <p className="text-xs text-muted">{p.reviewCost}</p>
      {write.isError && writtenForThese && (
        <p role="alert" className="text-xs text-negative">
          {errorText(copy, write.error)}
        </p>
      )}
    </div>
  );
  return (
    <section aria-label={p.reviewTitle} className={card}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-fg">
            <Sparkles size={14} aria-hidden="true" className="text-accent" />
            {p.reviewTitle}
          </h2>
          <p className="mt-0.5 text-xs text-muted-x">{p.reviewHint}</p>
        </div>
        <Link to="/ai/my-trading" className="text-xs font-medium">
          {p.reviewAskMore}
        </Link>
      </div>
      {stored.isPending && access === 'allowed' ? (
        <Skeleton className="h-24 w-full" />
      ) : review ? (
        <Review review={review} rewrite={writeButton(p.reviewRewrite)} />
      ) : (
        <div className="flex flex-col items-start gap-2">
          {writeButton(p.reviewWrite)}
          {stored.isError && (
            <p role="alert" className="text-xs text-negative">
              {errorText(copy, stored.error)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
