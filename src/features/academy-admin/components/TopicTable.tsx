import { Trash2 } from 'lucide-react';
import { Table, type Column } from '../../../components/ui/Table';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { AdminAcademyTopic } from '../../../types/domain';

/**
 * The Academy topics with their number of lessons and a delete per topic.
 * Delete is offered for every topic; the backend refuses one that still
 * holds lessons.
 */
export function TopicTable({
  topics,
  busy,
  onDelete,
}: {
  topics: readonly AdminAcademyTopic[];
  busy: boolean;
  onDelete: (topic: AdminAcademyTopic) => void;
}) {
  const t = useCopy().academyAdmin;
  const columns: Column<AdminAcademyTopic>[] = [
    {
      id: 'name',
      header: t.colTopicName,
      render: (topic) => (
        <span className="font-medium text-fg">{topic.name}</span>
      ),
    },
    {
      id: 'slug',
      header: t.colSlug,
      render: (topic) => (
        <span className="font-mono text-xs text-muted-dim">{topic.slug}</span>
      ),
    },
    {
      id: 'lessons',
      header: t.colLessons,
      numeric: true,
      render: (topic) => topic.articles,
    },
    {
      id: 'actions',
      header: t.colActions,
      render: (topic) => (
        <button
          type="button"
          disabled={busy}
          aria-label={formatCopy(t.deleteTopic, { name: topic.name })}
          title={t.delete}
          onClick={() => onDelete(topic)}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-dim hover:bg-raised-hover hover:text-negative disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      ),
    },
  ];
  return (
    <Table
      caption={t.topicsCaption}
      columns={columns}
      rows={topics}
      rowKey={(topic) => topic.id}
      emptyMessage={t.topicsEmpty}
      cards
    />
  );
}
