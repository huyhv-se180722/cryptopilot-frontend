import { useState, type ReactNode } from 'react';
import { EyeOff, MessageSquare, ShieldCheck } from 'lucide-react';
import { EmptyState, ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { CommentCaseDialog } from '../../features/moderation/components/CommentCaseDialog';
import { CommentQueueTable } from '../../features/moderation/components/CommentQueueTable';
import { HiddenPostDialog } from '../../features/moderation/components/HiddenPostDialog';
import { HiddenPostsTable } from '../../features/moderation/components/HiddenPostsTable';
import { ModerationCaseDialog } from '../../features/moderation/components/ModerationCaseDialog';
import { ModerationQueueTable } from '../../features/moderation/components/ModerationQueueTable';
import {
  QUEUE_PAGE_SIZE,
  useCommentQueue,
  useHiddenPosts,
  useModerationQueue,
} from '../../features/moderation/hooks/use-moderation';
import { useCopy } from '../../hooks/use-copy';
import { formatCopy } from '../../i18n/copy';
import { errorText } from '../../i18n/messages';

type Tab = 'queue' | 'comments' | 'hidden';

/**
 * SCR-36 Report moderation (SRS 3.11.3, UC-43), from the Figma
 * "Community Moderation" screen: the posts with OPEN or REVIEWING reports,
 * gathered by post, reported longest ago first; Review opens the post and
 * its reports for one decision. The prototype's per-report rows and its
 * Pending / Resolved filter are not kept: the backend gathers reports by
 * post and lists only the open ones.
 *
 * The Hidden posts tab (DEF-04) lists what a decision hid, so it can be
 * restored once its reports have left the queue. The Reported comments
 * tab (D-125) lists the comments with open reports the same way.
 */
export function AdminReportsPage() {
  const copy = useCopy();
  const m = copy.moderation;
  const [tab, setTab] = useState<Tab>('queue');
  const [queuePage, setQueuePage] = useState(1);
  const [hiddenPage, setHiddenPage] = useState(1);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [commentPage, setCommentPage] = useState(1);
  const [reviewingComment, setReviewingComment] = useState<string | null>(null);
  const queue = useModerationQueue(queuePage);
  const commentQueue = useCommentQueue(commentPage);
  const hidden = useHiddenPosts(hiddenPage);
  const total = queue.data?.total ?? 0;

  const queueBody = queue.isPending ? (
    <Loading />
  ) : queue.isError ? (
    <ErrorState
      message={errorText(copy, queue.error)}
      onRetry={() => void queue.refetch()}
    />
  ) : queue.data.items.length === 0 ? (
    <EmptyState icon={ShieldCheck} title={m.empty} description={m.emptyHint} />
  ) : (
    <>
      <ModerationQueueTable
        items={queue.data.items}
        onReview={(item) => setReviewing(item.post.id)}
      />
      <Pager page={queuePage} total={total} onChange={setQueuePage} />
    </>
  );

  const commentBody = commentQueue.isPending ? (
    <Loading />
  ) : commentQueue.isError ? (
    <ErrorState
      message={errorText(copy, commentQueue.error)}
      onRetry={() => void commentQueue.refetch()}
    />
  ) : commentQueue.data.items.length === 0 ? (
    <EmptyState
      icon={MessageSquare}
      title={m.comments.empty}
      description={m.comments.emptyHint}
    />
  ) : (
    <>
      <CommentQueueTable
        items={commentQueue.data.items}
        onReview={(item) => setReviewingComment(item.comment.id)}
      />
      <Pager
        page={commentPage}
        total={commentQueue.data.total}
        onChange={setCommentPage}
      />
    </>
  );

  const hiddenBody = hidden.isPending ? (
    <Loading />
  ) : hidden.isError ? (
    <ErrorState
      message={errorText(copy, hidden.error)}
      onRetry={() => void hidden.refetch()}
    />
  ) : hidden.data.items.length === 0 ? (
    <EmptyState
      icon={EyeOff}
      title={m.hiddenEmpty}
      description={m.hiddenEmptyHint}
    />
  ) : (
    <>
      <HiddenPostsTable
        items={hidden.data.items}
        onOpen={(post) => setRestoring(post.id)}
      />
      <Pager
        page={hiddenPage}
        total={hidden.data.total}
        onChange={setHiddenPage}
      />
    </>
  );

  return (
    <div className="w-full">
      <PageHeader
        size="sm"
        title={m.title}
        description={m.subtitle}
        actions={
          total > 0 ? (
            <Badge tone="warning">
              <MessageSquare size={11} aria-hidden="true" />
              {formatCopy(m.pending, { n: total })}
            </Badge>
          ) : undefined
        }
      />
      <Tabs
        label={m.tabsLabel}
        value={tab}
        onChange={(id) => setTab(id as Tab)}
        items={[
          {
            id: 'queue',
            label: m.tabQueue,
            panel: tab === 'queue' ? queueBody : null,
            ...(queue.data ? { count: queue.data.total } : {}),
          },
          {
            id: 'comments',
            label: m.tabComments,
            panel: tab === 'comments' ? commentBody : null,
            ...(commentQueue.data ? { count: commentQueue.data.total } : {}),
          },
          {
            id: 'hidden',
            label: m.tabHidden,
            panel: tab === 'hidden' ? hiddenBody : null,
            ...(hidden.data ? { count: hidden.data.total } : {}),
          },
        ]}
      />
      <ModerationCaseDialog
        postId={reviewing}
        onClose={() => setReviewing(null)}
      />
      <CommentCaseDialog
        commentId={reviewingComment}
        onClose={() => setReviewingComment(null)}
      />
      <HiddenPostDialog postId={restoring} onClose={() => setRestoring(null)} />
    </div>
  );
}

function Loading() {
  return (
    <div className="grid gap-2">
      {[0, 1, 2].map((k) => (
        <Skeleton key={k} className="h-12 w-full" />
      ))}
    </div>
  );
}

function Pager({
  page,
  total,
  onChange,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
}): ReactNode {
  const m = useCopy().moderation;
  const pages = Math.max(1, Math.ceil(total / QUEUE_PAGE_SIZE));
  if (pages <= 1) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-dim">
      <span>{formatCopy(m.pageOf, { page, pages })}</span>
      <Button
        variant="secondary"
        size="sm"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        {m.previous}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {m.next}
      </Button>
    </div>
  );
}
