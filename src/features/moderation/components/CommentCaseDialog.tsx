import { useId, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  EyeOff,
  RotateCcw,
  ShieldAlert,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { Alert, ErrorState } from '../../../components/feedback/States';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Skeleton } from '../../../components/ui/Skeleton';
import {
  fieldControlClass,
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from '../../../components/ui/field-styles';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import type {
  CommentModerationAction,
  CommentModerationCase,
} from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';
import {
  useCommentCase,
  useCommentDecision,
  useRestoreComment,
} from '../hooks/use-moderation';
import { postStatusTone, reasonTone } from './moderation-tones';

const NOTE_MAX = 500;
const ACTIONS: readonly {
  action: CommentModerationAction;
  icon: LucideIcon;
  variant: 'secondary' | 'danger';
}[] = [
  { action: 'DISMISS', icon: CheckCircle2, variant: 'secondary' },
  { action: 'WARN_USER', icon: ShieldAlert, variant: 'secondary' },
  { action: 'HIDE_COMMENT', icon: EyeOff, variant: 'secondary' },
  { action: 'REMOVE_COMMENT', icon: Trash2, variant: 'danger' },
  { action: 'BAN_USER', icon: Ban, variant: 'danger' },
];
/** Decisions that cannot be undone from this screen ask first. */
const CONFIRMED: readonly CommentModerationAction[] = [
  'REMOVE_COMMENT',
  'BAN_USER',
];

/**
 * Review of one reported comment (D-125, SCR-36): the comment as it is
 * now, each open report with the text the comment had when reported, an
 * optional note for the audit log (BR-57) and one decision for all
 * reports. A hidden comment can be restored unless its author is banned.
 * Once a comment is hidden its reports are decided and it leaves the queue,
 * and no list holds hidden comments: the dialog stays open on it, with
 * Restore, until the Admin closes it.
 */
export function CommentCaseDialog({
  commentId,
  onClose,
}: {
  /** null = closed. */
  commentId: string | null;
  onClose: () => void;
}) {
  const t = useCopy().moderation.comments;
  return (
    <Dialog
      open={commentId !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t.caseTitle}
      description={t.caseHint}
      size="lg"
    >
      {commentId && (
        <CaseBody key={commentId} commentId={commentId} onClose={onClose} />
      )}
    </Dialog>
  );
}

function CaseBody({
  commentId,
  onClose,
}: {
  commentId: string;
  onClose: () => void;
}) {
  const copy = useCopy();
  const m = copy.moderation;
  const t = m.comments;
  const { show } = useToast();
  const opened = useCommentCase(commentId);
  const decision = useCommentDecision();
  const restore = useRestoreComment();
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<CommentModerationAction | null>(
    null,
  );
  /** Set once this dialog hid the comment: it stays open to restore it. */
  const [hidden, setHidden] = useState(false);
  const busy = decision.pending || restore.pending;
  const noteId = useId();
  const tooLong = note.trim().length > NOTE_MAX;

  async function decide(action: CommentModerationAction) {
    if (tooLong) return;
    setConfirming(null);
    setNotice(null);
    const text = note.trim();
    const result = await decision.run(
      commentId,
      action,
      text === '' ? null : text,
    );
    if (result.status === 'success') {
      const done =
        action === 'BAN_USER' && !result.data.authorBanned
          ? t.doneBanBefore
          : t[`done${action}`];
      show({ tone: 'success', message: done });
      if (action === 'HIDE_COMMENT' && result.data.commentStatus === 'HIDDEN')
        setHidden(true);
      else onClose();
      return;
    }
    if (result.status !== 'error') return;
    const problem = problemOf(result.error);
    if (problem?.code === 'MODERATION_BAN_ADMIN_REFUSED')
      setNotice(m.cannotBanAdmin);
    else if (problem?.status === 404) {
      show({ tone: 'info', message: m.alreadyDecided });
      onClose();
    } else setNotice(errorText(copy, result.error));
  }

  async function restoreComment() {
    setNotice(null);
    const result = await restore.run(commentId);
    if (result.status === 'success') {
      show({ tone: 'success', message: t.restored });
      // The case was decided when the comment was hidden: nothing to read.
      if (hidden) onClose();
      else void opened.refetch();
    } else if (result.status === 'error')
      setNotice(
        problemOf(result.error)?.code === 'AUTHOR_BANNED'
          ? t.restoreAuthorBanned
          : errorText(copy, result.error),
      );
  }

  if (hidden)
    return (
      <div className="grid gap-4">
        {notice && <Alert tone="danger" title={notice} />}
        <div className="rounded-lg border border-warning-line bg-warning-soft px-4 py-3">
          <p className="text-sm font-semibold text-fg">{t.hiddenNow}</p>
          <p className="mt-1 text-xs text-fg-2">{t.hiddenNowHint}</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {copy.common.close}
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void restoreComment()}
          >
            <RotateCcw size={12} aria-hidden="true" />
            {t.restore}
          </Button>
        </div>
      </div>
    );
  if (opened.isPending)
    return (
      <div className="grid gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  if (opened.isError) {
    const gone = problemOf(opened.error)?.status === 404;
    return gone ? (
      <Alert tone="info" title={m.alreadyDecided} />
    ) : (
      <ErrorState
        message={errorText(copy, opened.error)}
        onRetry={() => void opened.refetch()}
      />
    );
  }

  const comment = opened.data.comment;
  const authorName = comment.author.displayName ?? copy.community.noName;
  return (
    <div className="grid gap-5">
      {notice && <Alert tone="danger" title={notice} />}
      <article className="rounded-xl border border-line bg-page-alt p-4">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-dim">
          <span>{formatCopy(m.by, { name: authorName })}</span>
          <span aria-hidden="true">·</span>
          <time
            dateTime={comment.createdAt}
            title={formatInstantUtc(comment.createdAt)}
          >
            {formatInstantLocal(comment.createdAt)}
          </time>
          <Badge tone={postStatusTone[comment.status]} withDot>
            {m[`status${comment.status}`]}
          </Badge>
        </div>
        <p className="text-xs text-muted-dim">
          {formatCopy(t.onPost, { title: comment.postTitle })}
        </p>
        <p className="mt-2 max-h-40 overflow-y-auto text-xs leading-relaxed break-words whitespace-pre-line text-fg-2">
          {comment.content}
        </p>
      </article>
      <ReportList data={opened.data} />

      {comment.status === 'HIDDEN' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-line bg-warning-soft px-4 py-3">
          <p className="text-xs text-fg-2">{t.restoreHint}</p>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void restoreComment()}
          >
            <RotateCcw size={12} aria-hidden="true" />
            {t.restore}
          </Button>
        </div>
      )}

      <div>
        <label htmlFor={noteId} className={fieldLabelClass}>
          {m.note}
        </label>
        <textarea
          id={noteId}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-invalid={tooLong || undefined}
          aria-describedby={noteId + '-hint'}
          className={classNames(fieldControlClass, 'resize-y')}
        />
        <div
          id={noteId + '-hint'}
          className="mt-1 flex justify-between gap-2 text-xs"
        >
          <span
            className={classNames(
              tooLong ? fieldErrorClass : fieldHintClass,
              'mt-0',
            )}
          >
            {tooLong ? m.noteTooLong : m.noteHint}
          </span>
          <span
            className={classNames(
              'font-mono',
              tooLong ? 'text-negative' : 'text-muted-x',
            )}
          >
            {note.trim().length}/{NOTE_MAX}
          </span>
        </div>
      </div>

      <fieldset>
        <legend className={fieldLabelClass}>{m.decisions}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {ACTIONS.map(({ action, icon: Icon, variant }) => (
            <button
              key={action}
              type="button"
              disabled={busy || tooLong}
              onClick={() =>
                CONFIRMED.includes(action)
                  ? setConfirming(action)
                  : void decide(action)
              }
              className={classNames(
                'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-50',
                variant === 'danger'
                  ? 'border-negative-line bg-negative-soft/40 hover:enabled:bg-negative-soft'
                  : 'border-line bg-raised hover:enabled:border-line-strong',
              )}
            >
              <Icon
                size={14}
                aria-hidden="true"
                className={classNames(
                  'mt-0.5 shrink-0',
                  variant === 'danger' ? 'text-negative' : 'text-muted',
                )}
              />
              <span>
                <span
                  className={classNames(
                    'block text-xs font-semibold',
                    variant === 'danger' ? 'text-negative' : 'text-fg',
                  )}
                >
                  {t[action]}
                </span>
                <span className="block text-xs text-muted-dim">
                  {t[`${action}Hint`]}
                </span>
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={
          confirming === 'BAN_USER'
            ? formatCopy(m.confirmBAN_USER, { name: authorName })
            : t.confirmREMOVE_COMMENT
        }
        description={
          confirming === 'BAN_USER'
            ? t.confirmBAN_USERBody
            : t.confirmREMOVE_COMMENTBody
        }
        size="sm"
        accent="negative"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(null)}>
              {copy.common.cancel}
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => confirming && void decide(confirming)}
            >
              {confirming ? t[confirming] : ''}
            </Button>
          </>
        }
      />
    </div>
  );
}

function ReportList({ data }: { data: CommentModerationCase }) {
  const copy = useCopy();
  const m = copy.moderation;
  const reasons = copy.community.reportDialog;
  return (
    <section aria-labelledby="comment-case-reports">
      <h3
        id="comment-case-reports"
        className="mb-2 text-xs font-semibold text-muted-x"
      >
        {formatCopy(m.reportsTitle, { n: data.reports.length })}
      </h3>
      <ul className="grid gap-2">
        {data.reports.map((report) => (
          <li
            key={report.id}
            className="rounded-lg border border-line px-3 py-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={reasonTone[report.reason]}>
                {reasons[report.reason]}
              </Badge>
              <span className="text-muted-dim">
                {formatCopy(m.reportedBy, {
                  name: report.reporter.displayName ?? copy.community.noName,
                })}
              </span>
              <time
                dateTime={report.createdAt}
                title={formatInstantUtc(report.createdAt)}
                className="ml-auto font-mono text-xs text-muted-x"
              >
                {formatInstantLocal(report.createdAt)}
              </time>
            </div>
            <p
              className={classNames(
                'mt-1.5 break-words',
                report.description ? 'text-fg-2' : 'text-muted-x italic',
              )}
            >
              {report.description ?? m.noDescription}
            </p>
            {report.reportedContent !== data.comment.content && (
              <p className="mt-1.5 rounded-md bg-raised px-2 py-1.5 break-words whitespace-pre-line text-muted-dim">
                <span className="font-semibold">
                  {m.comments.reportedText}:
                </span>{' '}
                {report.reportedContent}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
