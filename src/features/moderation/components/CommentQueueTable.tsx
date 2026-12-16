import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { CommentQueueItem } from '../../../types/domain';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';
import { postStatusTone, reasonTone } from './moderation-tones';

function When({ at }: { at: string }) {
  return (
    <time dateTime={at} title={formatInstantUtc(at)} className="font-mono">
      {formatInstantLocal(at)}
    </time>
  );
}

/**
 * The reported comments of SCR-36 (D-125): one row per comment with its
 * open reports counted, their reasons, the post it belongs to, the first
 * and last report and the comment's status.
 */
export function CommentQueueTable({
  items,
  onReview,
}: {
  items: readonly CommentQueueItem[];
  onReview: (item: CommentQueueItem) => void;
}) {
  const copy = useCopy();
  const m = copy.moderation;
  const t = m.comments;
  const reasons = copy.community.reportDialog;
  const name = (item: CommentQueueItem) =>
    item.comment.author.displayName ?? copy.community.noName;
  const columns: Column<CommentQueueItem>[] = [
    {
      id: 'comment',
      header: t.colComment,
      render: (item) => (
        <span className="line-clamp-2 block max-w-[320px] whitespace-normal text-fg">
          {item.comment.content}
        </span>
      ),
    },
    {
      id: 'post',
      header: t.colPost,
      render: (item) => (
        <span className="line-clamp-1 block max-w-[200px] whitespace-normal text-xs text-muted-dim">
          {item.comment.postTitle}
        </span>
      ),
    },
    { id: 'author', header: m.colAuthor, render: name },
    {
      id: 'reports',
      header: m.colReports,
      numeric: true,
      render: (item) => item.reportCount,
    },
    {
      id: 'reasons',
      header: m.colReasons,
      render: (item) => (
        <span className="flex flex-wrap gap-1">
          {item.reasons.map((reason) => (
            <Badge key={reason} tone={reasonTone[reason]}>
              {reasons[reason]}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      id: 'first',
      header: m.colFirst,
      render: (item) => <When at={item.firstReportedAt} />,
    },
    {
      id: 'last',
      header: m.colLast,
      render: (item) => <When at={item.lastReportedAt} />,
    },
    {
      id: 'status',
      header: m.colStatus,
      render: (item) => (
        <Badge tone={postStatusTone[item.comment.status]} withDot>
          {m[`status${item.comment.status}`]}
        </Badge>
      ),
    },
    {
      id: 'action',
      header: m.colAction,
      render: (item) => (
        <Button
          variant="secondary"
          size="sm"
          aria-label={formatCopy(t.review, { name: name(item) })}
          onClick={(event) => {
            event.stopPropagation();
            onReview(item);
          }}
        >
          {m.review}
        </Button>
      ),
    },
  ];
  return (
    <Table
      caption={t.caption}
      columns={columns}
      rows={items}
      rowKey={(item) => item.comment.id}
      onRowClick={onReview}
    />
  );
}
