import { useMemo, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ArrowLeft, ClipboardList, X } from 'lucide-react';
import { Alert, ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { PostForm } from '../../features/community/components/PostForm';
import { composerDraftOf } from '../../features/community/components/composer-draft';
import { postPath } from '../../features/community/components/post-format';
import {
  planShareImageOf,
  sharedPlanIdOf,
} from '../../features/community/components/plan-share';
import { DirectionText } from '../../features/trading-plan/components/PlanBadges';
import {
  planPrice,
  planRatio,
} from '../../features/trading-plan/components/plan-format';
import { usePlan } from '../../features/trading-plan/hooks/use-plans';
import {
  usePost,
  useSavePost,
} from '../../features/community/hooks/use-community';
import {
  useMarketPairs,
  usePairLookup,
} from '../../features/market/hooks/use-market-data';
import { useCopy } from '../../hooks/use-copy';
import { useFeature } from '../../hooks/use-entitlement';
import { useToast } from '../../hooks/use-toast';
import { formatCopy } from '../../i18n/copy';
import { errorText, messageText } from '../../i18n/messages';
import type {
  MarketPair,
  PostDetail,
  PostDraft,
  TradingPlan,
} from '../../types/domain';
import { pairLabel } from '../../utils/pair-label';

/**
 * SCR-26 Create / edit post (SRS 3.7.2): a new post at /community/new,
 * an own post at /community/:postId/edit. Publishing shows MSG33, saving
 * an edit MSG14; both open the post. `/community/new?plan=<id>` shares
 * one of the Trader's plans (D-165): the post is prefilled from the plan,
 * the chart picture taken on the plan's screen is uploaded with it, and the
 * plan is attached until the author removes it.
 */
export function PostEditorPage() {
  const { postId } = useParams();
  const [params] = useSearchParams();
  const planId = postId ? null : sharedPlanIdOf(params);
  return postId ? (
    <EditPost postId={postId} />
  ) : planId ? (
    <SharePlan planId={planId} />
  ) : (
    <Editor />
  );
}

/** What a new post shares: the plan, its pair and the chart picture. */
interface PlanShare {
  plan: TradingPlan;
  pair: MarketPair | undefined;
  image: File | null;
}

function SharePlan({ planId }: { planId: string }) {
  const copy = useCopy();
  const plan = usePlan(planId);
  const pairOf = usePairLookup();
  const spot = useMarketPairs('spot');
  const futures = useMarketPairs('futures');
  const location = useLocation();
  // Read once: the state is the plan screen's, handed over on the way here.
  const [image] = useState(() => planShareImageOf(location.state));
  // The prefilled title names the pair, so its market's list comes first.
  const pairsPending =
    plan.data?.market === 'futures' ? futures.isPending : spot.isPending;
  if (plan.isPending || (plan.isSuccess && pairsPending))
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  if (plan.isError)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <ErrorState
          message={
            plan.missing ? copy.plan.notFound : errorText(copy, plan.error)
          }
          {...(plan.missing ? {} : { onRetry: () => void plan.refetch() })}
        />
      </div>
    );
  return (
    <Editor
      share={{
        plan: plan.data,
        pair: pairOf(plan.data.pairId, plan.data.market),
        image,
      }}
    />
  );
}

/** The new post's title, text and stance, written from the plan. */
function planDraft(
  copy: ReturnType<typeof useCopy>,
  { plan, pair }: PlanShare,
) {
  const s = copy.community.sharedPlan;
  const symbol = pair ? pairLabel(pair.symbol) : '';
  const direction = copy.plan[`direction${plan.direction}`];
  const args = {
    symbol,
    direction,
    market: plan.market === 'futures' ? copy.market.futures : copy.market.spot,
    entryType: copy.plan[`entry${plan.entryType}`],
    entry: planPrice(plan.entryPrice),
    stopLoss: planPrice(plan.stopLoss),
    takeProfit: planPrice(plan.takeProfit),
    rr: planRatio(plan.snapshot.riskRewardRatio),
  };
  return {
    title: formatCopy(s.title, args).replace(/\s+/g, ' ').trim(),
    content: formatCopy(s.content, args),
    sentiment: plan.direction === 'LONG' ? 'BULLISH' : 'BEARISH',
    media: [],
  } as const;
}

function AttachedPlan({
  share,
  onRemove,
}: {
  share: PlanShare;
  onRemove: () => void;
}) {
  const copy = useCopy();
  const s = copy.community.sharedPlan;
  const { plan, pair } = share;
  return (
    <section
      aria-label={s.attached}
      className="mb-4 flex flex-wrap items-start gap-3 rounded-xl border border-line bg-raised p-3"
    >
      <ClipboardList
        size={16}
        aria-hidden="true"
        className="mt-0.5 text-muted"
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
          {s.attached}
          {pair && <span>{pairLabel(pair.symbol)}</span>}
          <DirectionText direction={plan.direction} />
        </p>
        <p className="mt-0.5 font-mono text-xs text-fg-2">
          {s.entry} {planPrice(plan.entryPrice)} · {s.stopLoss}{' '}
          {planPrice(plan.stopLoss)} · {s.takeProfit}{' '}
          {planPrice(plan.takeProfit)} · {s.rr}{' '}
          {planRatio(plan.snapshot.riskRewardRatio)}
        </p>
        <p className="mt-1 text-xs text-muted">{s.attachedHint}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-fg-2"
      >
        <X size={13} aria-hidden="true" />
        {s.remove}
      </button>
    </section>
  );
}

function EditPost({ postId }: { postId: string }) {
  const copy = useCopy();
  const post = usePost(postId);
  if (post.isPending)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  if (post.isError)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <ErrorState
          message={errorText(copy, post.error)}
          onRetry={() => void post.refetch()}
        />
      </div>
    );
  if (!post.data.mine)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Alert tone="warning" title={copy.community.form.notYours} />
      </div>
    );
  return <Editor post={post.data} />;
}

function Editor({ post, share }: { post?: PostDetail; share?: PlanShare }) {
  const copy = useCopy();
  const c = copy.community;
  const navigate = useNavigate();
  const { show } = useToast();
  const save = useSavePost(post?.id);
  /**
   * The plan still attached. Removing it keeps the editor, and so all that
   * was written: navigating to /community/new would mount another editor
   * and lose it.
   */
  const [attached, setAttached] = useState(share ?? null);
  const removePlan = () => {
    setAttached(null);
    // The address follows without a navigation (which would remount the
    // editor): a reload then opens a plain new post.
    window.history.replaceState(window.history.state, '', '/community/new');
  };
  // Unknown entitlements leave the choice to the backend (MSG29).
  const videoAllowed = useFeature('VIDEO_POST') !== 'locked';
  const spot = useMarketPairs('spot');
  const futures = useMarketPairs('futures');
  const coins = useMemo(() => {
    const set = new Set<string>();
    for (const pair of [...(spot.data ?? []), ...(futures.data ?? [])])
      if (pair.baseAsset) set.add(pair.baseAsset);
    return [...set].sort();
  }, [spot.data, futures.data]);

  // `?coin=BTC` from a coin's page tags the new post with it.
  const [params] = useSearchParams();
  const coin = (params.get('coin') ?? '').toUpperCase();
  // What was written in the Post dialog before it was expanded.
  const location = useLocation();
  const draft = post ? null : composerDraftOf(location.state);
  // The plan's coin is tagged by the server too; shown here from the start.
  const planCoin = share?.pair?.baseAsset ?? null;
  const initialCoins = [
    ...new Set([
      ...(planCoin ? [planCoin] : []),
      ...(!post && /^[A-Z0-9]{1,20}$/.test(coin) ? [coin] : []),
      ...(draft?.coins ?? []),
    ]),
  ].slice(0, 5);
  const back = post
    ? postPath(post.id)
    : attached
      ? `/plans/${attached.plan.id}`
      : '/community';
  // Written once, when the editor opens on the plan.
  const [shared] = useState(() => (share ? planDraft(copy, share) : null));

  async function submit(draft: PostDraft) {
    const result = await save.run(
      attached ? { ...draft, planId: attached.plan.id } : draft,
    );
    if (result.status === 'success') {
      show({
        tone: 'success',
        message: messageText(copy, post ? 'MSG14' : 'MSG33'),
      });
      navigate(postPath(result.data.id), { replace: true });
      return null;
    }
    return result.status === 'error' ? result.error : null;
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Link
        to={back}
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted no-underline hover:text-fg-2"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        {post ? post.title : attached ? copy.plan.backToPlan : c.backToFeed}
      </Link>
      <PageHeader
        title={post ? c.form.editTitle : c.form.newTitle}
        description={c.form.subtitle}
      />
      <Card padding="lg">
        {attached && <AttachedPlan share={attached} onRemove={removePlan} />}
        <PostForm
          {...(post
            ? { post }
            : {
                initialCoins,
                ...(shared
                  ? { initialDraft: shared }
                  : draft
                    ? { initialDraft: draft }
                    : {}),
                ...(share
                  ? {
                      initialMarket: share.plan.market,
                      ...(share.image ? { initialImages: [share.image] } : {}),
                    }
                  : {}),
              })}
          videoAllowed={videoAllowed}
          coinSuggestions={coins}
          onSubmit={submit}
          onCancel={() => navigate(back)}
        />
      </Card>
    </div>
  );
}
