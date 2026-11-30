import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, ErrorState } from '../../../components/feedback/States';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import {
  MODERATION_KEY,
  useAdminPost,
  useRestorePost,
} from '../hooks/use-moderation';
import { PostPreview } from './PostPreview';

/**
 * DEF-04: a hidden post read with `GET admin/posts/{id}` and restored with
 * `POST admin/posts/{id}/restore` (UC-43). A post restored or removed
 * meanwhile closes the dialog with a notice; the list reads again either way.
 */
export function HiddenPostDialog({
  postId,
  onClose,
}: {
  /** null = closed. */
  postId: string | null;
  onClose: () => void;
}) {
  const copy = useCopy();
  return (
    <Dialog
      open={postId !== null}
      onOpenChange={(open) => !open && onClose()}
      title={copy.moderation.hiddenTitle}
      description={copy.moderation.restoreHint}
      size="lg"
    >
      {postId && <Body key={postId} postId={postId} onClose={onClose} />}
    </Dialog>
  );
}

function Body({ postId, onClose }: { postId: string; onClose: () => void }) {
  const copy = useCopy();
  const m = copy.moderation;
  const { show } = useToast();
  const client = useQueryClient();
  const post = useAdminPost(postId);
  const restore = useRestorePost();
  const [notice, setNotice] = useState<string | null>(null);

  async function restorePost() {
    setNotice(null);
    const result = await restore.run(postId);
    if (result.status === 'success') {
      show({ tone: 'success', message: m.restored });
      onClose();
      return;
    }
    if (result.status !== 'error') return;
    const problem = problemOf(result.error);
    if (problem?.code === 'AUTHOR_BANNED') setNotice(m.restoreAuthorBanned);
    else if (problem?.code === 'POST_NOT_HIDDEN' || problem?.status === 404) {
      show({ tone: 'info', message: m.restoreGone });
      void client.invalidateQueries({ queryKey: MODERATION_KEY });
      onClose();
    } else setNotice(errorText(copy, result.error));
  }

  if (post.isPending)
    return (
      <div className="grid gap-3">
        <Skeleton className="h-32 w-full" />
      </div>
    );
  if (post.isError)
    return problemOf(post.error)?.status === 404 ? (
      <Alert tone="info" title={m.restoreGone} />
    ) : (
      <ErrorState
        message={errorText(copy, post.error)}
        onRetry={() => void post.refetch()}
      />
    );

  return (
    <div className="grid gap-5">
      {notice && <Alert tone="danger" title={notice} />}
      <PostPreview post={post.data} />
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {copy.common.cancel}
        </Button>
        <Button
          disabled={restore.pending || post.data.status !== 'HIDDEN'}
          onClick={() => void restorePost()}
        >
          <RotateCcw size={12} aria-hidden="true" />
          {m.restore}
        </Button>
      </div>
    </div>
  );
}
