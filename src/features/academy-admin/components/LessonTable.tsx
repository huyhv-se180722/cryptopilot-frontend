import { Link } from 'react-router-dom';
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { AdminAcademyArticleSummary } from '../../../types/domain';
import {
  formatInstantLocal,
  formatInstantUtc,
} from '../../../utils/instant-format';
import type { LessonAction } from '../hooks/use-academy-admin';
import { lessonTone } from '../academy-admin-format';

const actionClass =
  'inline-flex size-8 items-center justify-center rounded-lg text-muted-dim no-underline hover:bg-raised-hover hover:text-fg-2 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * The lessons of the Academy console (T-114): title and slug, topic,
 * level, status, last change, and per lesson edit, publish or hide, and
 * delete. Delete is offered for every lesson; the backend refuses a
 * published one (hide it first).
 */
export function LessonTable({
  lessons,
  busy,
  onAction,
}: {
  lessons: readonly AdminAcademyArticleSummary[];
  /** The lesson an action is running on; every button waits. */
  busy: string | null;
  onAction: (action: LessonAction, lesson: AdminAcademyArticleSummary) => void;
}) {
  const t = useCopy().academyAdmin;
  const columns: Column<AdminAcademyArticleSummary>[] = [
    {
      id: 'title',
      header: t.colTitle,
      render: (l) => (
        <span className="block max-w-[360px] whitespace-normal">
          <Link
            to={'/admin/academy/' + l.id}
            className="line-clamp-2 font-medium text-fg no-underline hover:text-primary"
          >
            {l.title}
          </Link>
          <span className="font-mono text-xs text-muted-dim">{l.slug}</span>
        </span>
      ),
    },
    { id: 'topic', header: t.colTopic, render: (l) => l.topicName },
    {
      id: 'level',
      header: t.colLevel,
      render: (l) => t[`level${l.level}`],
    },
    {
      id: 'status',
      header: t.colStatus,
      render: (l) => (
        <Badge tone={lessonTone[l.status]} withDot>
          {t[`status${l.status}`]}
        </Badge>
      ),
    },
    {
      id: 'updated',
      header: t.colUpdated,
      render: (l) => (
        <time
          dateTime={l.updatedAt}
          title={formatInstantUtc(l.updatedAt)}
          className="font-mono"
        >
          {formatInstantLocal(l.updatedAt)}
        </time>
      ),
    },
    {
      id: 'actions',
      header: t.colActions,
      render: (l) => {
        const published = l.status === 'PUBLISHED';
        return (
          <span className="flex items-center gap-1">
            <Link
              to={'/admin/academy/' + l.id}
              aria-label={formatCopy(t.editLesson, { title: l.title })}
              title={t.edit}
              className={actionClass}
            >
              <Pencil size={14} aria-hidden="true" />
            </Link>
            <button
              type="button"
              disabled={busy !== null}
              aria-label={formatCopy(
                published ? t.hideLesson : t.publishLesson,
                { title: l.title },
              )}
              title={published ? t.hide : t.publish}
              onClick={() => onAction(published ? 'hide' : 'publish', l)}
              className={actionClass + ' hover:text-primary'}
            >
              {published ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              aria-label={formatCopy(t.deleteLesson, { title: l.title })}
              title={t.delete}
              onClick={() => onAction('remove', l)}
              className={actionClass + ' hover:text-negative'}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </span>
        );
      },
    },
  ];
  return (
    <Table
      caption={t.caption}
      columns={columns}
      rows={lessons}
      rowKey={(l) => l.id}
      cards
    />
  );
}
