import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GraduationCap, Plus } from 'lucide-react';
import { EmptyState, ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Skeleton } from '../../components/ui/Skeleton';
import { buttonClassName } from '../../components/ui/button-styles';
import { academyAdminErrorText } from '../../features/academy-admin/academy-admin-errors';
import { LessonTable } from '../../features/academy-admin/components/LessonTable';
import { TopicTable } from '../../features/academy-admin/components/TopicTable';
import {
  LESSONS_PAGE_SIZE,
  useAdminLessons,
  useAdminTopics,
  useLessonAction,
  useRemoveTopic,
  type LessonAction,
} from '../../features/academy-admin/hooks/use-academy-admin';
import { useCopy } from '../../hooks/use-copy';
import { useToast } from '../../hooks/use-toast';
import { formatCopy } from '../../i18n/copy';
import type {
  AcademyArticleStatus,
  AdminAcademyArticleSummary,
  AdminAcademyTopic,
} from '../../types/domain';

type Filter = AcademyArticleStatus | 'ALL';
const STATUSES: readonly AcademyArticleStatus[] = [
  'DRAFT',
  'PUBLISHED',
  'HIDDEN',
];

/**
 * The Academy console (T-114): every lesson in every status, filtered by
 * status, with publish, hide and delete per lesson (delete asks first), a
 * link to the lesson form, and the topics with delete. The backend refuses
 * deleting a published lesson or a topic that still holds lessons, and its
 * reason is shown. No SRS screen: its layout follows the news console.
 */
export function AdminAcademyPage() {
  const copy = useCopy();
  const t = copy.academyAdmin;
  const { show } = useToast();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AdminAcademyArticleSummary | null>(
    null,
  );
  const [deletingTopic, setDeletingTopic] = useState<AdminAcademyTopic | null>(
    null,
  );
  const list = useAdminLessons(filter === 'ALL' ? null : filter, page);
  const topics = useAdminTopics();
  const action = useLessonAction();
  const removeTopic = useRemoveTopic();
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LESSONS_PAGE_SIZE));
  if (list.data && !list.isPlaceholderData && page > pages) setPage(pages);

  async function run(kind: LessonAction, lesson: AdminAcademyArticleSummary) {
    setBusy(lesson.id);
    const result = await action.run(kind, lesson.id);
    setBusy(null);
    if (result.status === 'error')
      show({
        tone: 'error',
        message: academyAdminErrorText(copy, result.error),
      });
    else if (result.status === 'success')
      show({
        tone: 'success',
        message:
          kind === 'publish'
            ? t.published
            : kind === 'hide'
              ? t.hidden
              : t.deleted,
      });
  }

  async function deleteTopic(topic: AdminAcademyTopic) {
    const result = await removeTopic.run(topic.id);
    if (result.status === 'error')
      show({
        tone: 'error',
        message: academyAdminErrorText(copy, result.error),
      });
    else if (result.status === 'success')
      show({ tone: 'success', message: t.topicDeleted });
  }

  function onAction(kind: LessonAction, lesson: AdminAcademyArticleSummary) {
    if (kind === 'remove') setDeleting(lesson);
    else void run(kind, lesson);
  }

  const body = list.isPending ? (
    <div className="grid gap-2">
      {[0, 1, 2].map((k) => (
        <Skeleton key={k} className="h-14 w-full" />
      ))}
    </div>
  ) : list.isError ? (
    <ErrorState
      message={academyAdminErrorText(copy, list.error)}
      onRetry={() => void list.refetch()}
    />
  ) : list.data.items.length === 0 ? (
    <EmptyState
      icon={GraduationCap}
      title={t.empty}
      {...(filter !== 'ALL' ? { description: t.emptyFiltered } : {})}
    />
  ) : (
    <>
      <LessonTable lessons={list.data.items} busy={busy} onAction={onAction} />
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-dim">
          <span>{formatCopy(t.pageOf, { page, pages })}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t.previous}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t.next}
          </Button>
        </div>
      )}
    </>
  );

  return (
    <div className="w-full">
      <PageHeader
        size="sm"
        title={t.title}
        description={t.subtitle}
        actions={
          <Link
            to="/admin/academy/new"
            className={buttonClassName('primary', 'sm', 'no-underline')}
          >
            <Plus size={14} aria-hidden="true" />
            {t.newLesson}
          </Link>
        }
      />
      <div className="mb-3 overflow-x-auto">
        <SegmentedControl<Filter>
          label={t.statusFilter}
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setPage(1);
          }}
          options={[
            { value: 'ALL', label: t.statusAll },
            ...STATUSES.map((s) => ({ value: s, label: t[`status${s}`] })),
          ]}
        />
      </div>
      {body}
      <section className="mt-8" aria-labelledby="academy-topics">
        <h2 id="academy-topics" className="text-sm font-semibold text-fg">
          {t.topicsTitle}
        </h2>
        <p className="mb-3 text-xs text-muted-dim">{t.topicsHint}</p>
        {topics.isPending ? (
          <Skeleton className="h-32 w-full" />
        ) : topics.isError ? (
          <ErrorState
            message={academyAdminErrorText(copy, topics.error)}
            onRetry={() => void topics.refetch()}
          />
        ) : (
          <TopicTable
            topics={topics.data}
            busy={removeTopic.pending}
            onDelete={setDeletingTopic}
          />
        )}
      </section>
      <Dialog
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        title={t.deleteTitle}
        description={t.deleteBody}
        size="sm"
        accent="negative"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const lesson = deleting;
                setDeleting(null);
                if (lesson) void run('remove', lesson);
              }}
            >
              {t.delete}
            </Button>
          </>
        }
      />
      <Dialog
        open={deletingTopic !== null}
        onOpenChange={(next) => !next && setDeletingTopic(null)}
        title={t.deleteTopicTitle}
        description={t.deleteTopicBody}
        size="sm"
        accent="negative"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeletingTopic(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const topic = deletingTopic;
                setDeletingTopic(null);
                if (topic) void deleteTopic(topic);
              }}
            >
              {t.delete}
            </Button>
          </>
        }
      />
    </div>
  );
}
