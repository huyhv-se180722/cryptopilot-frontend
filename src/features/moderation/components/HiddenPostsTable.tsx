import { Button } from '../../../components/ui/Button';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { PostSummary } from '../../../types/domain';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';

/**
 * DEF-04: the hidden posts, hidden most recently first, in the same table
 * as the SCR-36 queue. The backend orders them by their last change, which
 * for a hidden post is when it was hidden; it keeps no reason with the post
 * (the decision note lives in the audit log).
 */
export function HiddenPostsTable({
  items,
  onOpen,
}: {
  items: readonly PostSummary[];
  onOpen: (post: PostSummary) => void;
}) {
  const copy = useCopy();
  const m = copy.moderation;
  const columns: Column<PostSummary>[] = [
    {
      id: 'post',
      header: m.colPost,
      render: (post) => (
        <span className="block max-w-[340px] whitespace-normal">
          <span className="line-clamp-1 font-medium text-fg">{post.title}</span>
          <span className="line-clamp-1 text-xs text-muted-dim">
            {post.excerpt}
          </span>
        </span>
      ),
    },
    {
      id: 'author',
      header: m.colAuthor,
      render: (post) => post.author.displayName ?? copy.community.noName,
    },
    {
      id: 'hidden',
      header: m.colHiddenAt,
      render: (post) => (
        <time
          dateTime={post.updatedAt}
          title={formatInstantUtc(post.updatedAt)}
          className="font-mono"
        >
          {formatInstantLocal(post.updatedAt)}
        </time>
      ),
    },
    {
      id: 'action',
      header: m.colAction,
      render: (post) => (
        <Button
          variant="secondary"
          size="sm"
          aria-label={formatCopy(m.openHidden, { title: post.title })}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(post);
          }}
        >
          {m.view}
        </Button>
      ),
    },
  ];
  return (
    <Table
      caption={m.hiddenCaption}
      columns={columns}
      rows={items}
      rowKey={(post) => post.id}
      onRowClick={onOpen}
    />
  );
}
