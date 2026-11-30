import { Badge } from '../../../components/ui/Badge';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { PostDetail } from '../../../types/domain';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';
import { postStatusTone } from './moderation-tones';

/** A post whatever its status, as a moderator reads it (BR-47). */
export function PostPreview({ post }: { post: PostDetail }) {
  const copy = useCopy();
  const m = copy.moderation;
  return (
    <article className="rounded-xl border border-line bg-page-alt p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-dim">
        <span>
          {formatCopy(m.by, {
            name: post.author.displayName ?? copy.community.noName,
          })}
        </span>
        <span aria-hidden="true">·</span>
        <time
          dateTime={post.createdAt}
          title={formatInstantUtc(post.createdAt)}
        >
          {formatInstantLocal(post.createdAt)}
        </time>
        <Badge tone={postStatusTone[post.status]} withDot>
          {m[`status${post.status}`]}
        </Badge>
        {post.official && <Badge tone="info">{m.official}</Badge>}
      </div>
      <h3 className="text-sm font-semibold text-fg">{post.title}</h3>
      <p className="mt-2 max-h-48 overflow-y-auto text-xs leading-relaxed break-words whitespace-pre-line text-fg-2">
        {post.content}
      </p>
      {(post.media.length > 0 || post.coins.length > 0) && (
        <p className="mt-2 flex flex-wrap gap-2 text-xs text-muted-dim">
          {post.coins.map((coin) => (
            <span key={coin} className="font-mono font-semibold text-primary">
              ${coin}
            </span>
          ))}
          {post.media.length > 0 && (
            <span>{formatCopy(m.media, { n: post.media.length })}</span>
          )}
        </p>
      )}
    </article>
  );
}
