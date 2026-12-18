import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Lightbulb,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { hashKey } from '@tanstack/react-query';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useCopy, useLocale } from '../../../hooks/use-copy';
import { useFeature } from '../../../hooks/use-entitlement';
import { useAiQuota } from '../../ai-assistant/hooks/use-ai-assistant';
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

/**
 * The invitation to write the first review of these filters: a dark banner
 * in either theme, the rising line behind it only a pattern, its three chips
 * what the review holds. Stacks below md, where the line is left out.
 */
function ReviewBanner({
  quota,
  busy,
  disabled,
  error,
  onWrite,
}: {
  quota: string;
  busy: boolean;
  disabled: boolean;
  error: ReactNode;
  onWrite: () => void;
}) {
  const p = useCopy().performance;
  const chips = [
    { label: p.reviewChipStrengths, icon: Check, color: 'text-[#5ee0a0]' },
    {
      label: p.reviewChipMistakes,
      icon: TriangleAlert,
      color: 'text-[#ffb35c]',
    },
    { label: p.reviewChipTips, icon: Lightbulb, color: 'text-[#9aa8ff]' },
  ];
  return (
    <section
      aria-label={p.reviewTitle}
      className="relative flex min-h-[168px] flex-col items-stretch gap-6 overflow-hidden rounded-[20px] bg-[#171c4d] p-6 md:flex-row md:items-center md:gap-8 md:px-8"
    >
      <svg
        aria-hidden="true"
        width="520"
        height="168"
        viewBox="0 0 520 168"
        className="pointer-events-none absolute right-[220px] top-0 hidden opacity-[0.22] md:block"
      >
        <polyline
          points="0,150 80,132 150,138 220,96 290,112 360,70 440,58 520,20"
          fill="none"
          stroke="#9aa8ff"
          strokeWidth="2.5"
        />
      </svg>
      <div className="relative flex min-w-0 flex-1 flex-col gap-2.5">
        <span className="self-start rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-[#c7cdff]">
          {p.reviewBadge}
        </span>
        <h2 className="m-0 text-[22px] font-bold leading-tight text-white md:text-[26px]">
          {p.reviewInvite}
        </h2>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {chips.map(({ label, icon: Icon, color }) => (
            <li
              key={label}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-2.5 py-1 text-[13px] text-[#e6e9ff]"
            >
              <Icon
                size={14}
                strokeWidth={2.5}
                aria-hidden="true"
                className={color}
              />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative flex flex-none flex-col items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={onWrite}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border-0 bg-white px-7 py-3.5 text-base font-semibold text-[#171c4d] hover:bg-[#e9ecff] disabled:cursor-not-allowed disabled:opacity-60 max-md:w-full max-md:justify-center"
        >
          {busy ? p.reviewWriting : p.reviewWrite}
          {!busy && (
            <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
          )}
        </button>
        <span className="text-[13px] text-[#c7cdff]">{quota}</span>
        {error}
      </div>
    </section>
  );
}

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
  // At the top of the page the review stays short: the summary and the
  // actions; what works and what costs you open on demand.
  const [open, setOpen] = useState(false);
  const details = review.strengths.length + review.weaknesses.length > 0;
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
      <Points title={p.reviewActions} points={review.actions} ordered />
      {details && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex items-center gap-1 self-start text-xs font-medium text-link"
        >
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={open ? 'rotate-180' : undefined}
          />
          {open ? p.reviewLess : p.reviewMore}
        </button>
      )}
      {open && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Points title={p.reviewStrengths} points={review.strengths} />
          <Points title={p.reviewWeaknesses} points={review.weaknesses} />
        </div>
      )}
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
  // Only where the review opens: a locked card has no button to count for.
  const quota = useAiQuota(access !== 'locked');
  // A failure belongs to the filters it was asked for, not to the next ones.
  const writtenForThese =
    write.variables !== undefined &&
    hashKey([write.variables.filter, write.variables.language]) ===
      hashKey([filter, language]);

  if (access === 'locked') {
    return <PerformanceLock title={p.reviewTitle} tier="PREMIUM" />;
  }
  const review = stored.data ?? null;
  const left = quota.data?.remaining;
  const quotaText =
    quota.data?.canAsk === false
      ? p.reviewQuotaNone
      : left === undefined || left === null
        ? p.reviewQuotaOne
        : formatCopy(p.reviewQuotaLeft, { n: left });
  const writeError = write.isError && writtenForThese && (
    <p role="alert" className="text-xs text-negative">
      {errorText(copy, write.error)}
    </p>
  );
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
      <p className="text-xs text-muted">{quotaText}</p>
      {writeError}
    </div>
  );
  if (!review && !(stored.isPending && access === 'allowed'))
    return (
      <div className="flex flex-col gap-2">
        <ReviewBanner
          quota={quotaText}
          busy={write.isPending}
          disabled={write.isPending || quota.data?.canAsk === false}
          onWrite={() => write.mutate({ filter, language })}
          error={
            write.isError &&
            writtenForThese && (
              <p
                role="alert"
                className="max-w-56 text-center text-xs text-[#ffb4bf]"
              >
                {errorText(copy, write.error)}
              </p>
            )
          }
        />
        {stored.isError && (
          <p role="alert" className="text-xs text-negative">
            {errorText(copy, stored.error)}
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
      {review ? (
        <Review review={review} rewrite={writeButton(p.reviewRewrite)} />
      ) : (
        <Skeleton className="h-24 w-full" />
      )}
    </section>
  );
}
