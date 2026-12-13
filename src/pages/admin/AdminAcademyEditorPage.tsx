import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Alert, ErrorState } from '../../components/feedback/States';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  fieldControlClass,
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from '../../components/ui/field-styles';
import {
  academyAdminErrorText,
  academyAdminProblem,
} from '../../features/academy-admin/academy-admin-errors';
import { lessonTone } from '../../features/academy-admin/academy-admin-format';
import {
  useAdminLesson,
  useAdminTopics,
  useSaveLesson,
} from '../../features/academy-admin/hooks/use-academy-admin';
import { useCopy } from '../../hooks/use-copy';
import { useToast } from '../../hooks/use-toast';
import { formatCopy } from '../../i18n/copy';
import type { Copy } from '../../i18n/locales/en';
import type {
  AcademyArticleDraft,
  AcademyLevel,
  AdminAcademyArticle,
} from '../../types/domain';
import { classNames } from '../../utils/class-names';

const LIST = '/admin/academy';
const LEVELS: readonly AcademyLevel[] = [
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
];
/** The backend's own patterns (`ArticleRequest`). */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const APP_LINK = /^\/([^/].*)?$/;
const HTTPS_URL = /^https:\/\/\S+$/;

interface Form {
  topic: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  level: AcademyLevel;
  readingMinutes: string;
  sortOrder: string;
  pathOrder: string;
  appLink: string;
  coverImageUrl: string;
  coverCredit: string;
}
type Field = keyof Form;
type Errors = Partial<Record<Field, string>>;

const EMPTY: Form = {
  topic: '',
  slug: '',
  title: '',
  summary: '',
  body: '',
  level: 'BEGINNER',
  readingMinutes: '5',
  sortOrder: '0',
  pathOrder: '',
  appLink: '',
  coverImageUrl: '',
  coverCredit: '',
};

function formOf(lesson: AdminAcademyArticle): Form {
  return {
    topic: lesson.topic,
    slug: lesson.slug,
    title: lesson.title,
    summary: lesson.summary,
    body: lesson.body,
    level: lesson.level,
    readingMinutes: String(lesson.readingMinutes),
    sortOrder: String(lesson.sortOrder),
    pathOrder: lesson.pathOrder === null ? '' : String(lesson.pathOrder),
    appLink: lesson.appLink ?? '',
    coverImageUrl: lesson.coverImageUrl ?? '',
    coverCredit: lesson.coverCredit ?? '',
  };
}

function labelOf(t: Copy['academyAdmin'], field: Field): string {
  const labels: Record<Field, string> = {
    topic: t.topic,
    slug: t.slug,
    title: t.lessonTitle,
    summary: t.summary,
    body: t.body,
    level: t.level,
    readingMinutes: t.readingMinutes,
    sortOrder: t.sortOrder,
    pathOrder: t.pathOrder,
    appLink: t.appLink,
    coverImageUrl: t.coverImageUrl,
    coverCredit: t.coverCredit,
  };
  return labels[field];
}

const isWhole = (text: string) => /^\d+$/.test(text.trim());

/** The checks of `ArticleRequest`, so a form the backend would refuse is not sent. */
function validate(t: Copy['academyAdmin'], form: Form): Errors {
  const errors: Errors = {};
  const required = (field: Field) =>
    formatCopy(t.required, { field: labelOf(t, field).toLowerCase() });
  for (const field of ['topic', 'slug', 'title', 'summary', 'body'] as const)
    if (!form[field].trim()) errors[field] = required(field);
  const slug = form.slug.trim();
  if (slug && (slug.length > 120 || !SLUG.test(slug)))
    errors.slug = t.slugInvalid;
  const range = (field: Field, min: number, max: number, optional = false) => {
    const value = form[field].trim();
    if (!value && optional) return;
    if (!isWhole(value) || Number(value) < min || Number(value) > max)
      errors[field] = formatCopy(t.numberRange, {
        field: labelOf(t, field),
        min,
        max,
      });
  };
  range('readingMinutes', 1, 120);
  range('sortOrder', 0, 1_000_000);
  range('pathOrder', 1, 1_000_000, true);
  if (form.appLink.trim() && !APP_LINK.test(form.appLink.trim()))
    errors.appLink = t.appLinkHint;
  if (form.coverImageUrl.trim() && !HTTPS_URL.test(form.coverImageUrl.trim()))
    errors.coverImageUrl = t.coverImageUrlHint;
  return errors;
}

function draftOf(form: Form): AcademyArticleDraft {
  const optional = (text: string) => (text.trim() ? text.trim() : null);
  return {
    topic: form.topic,
    slug: form.slug.trim(),
    title: form.title.trim(),
    summary: form.summary.trim(),
    body: form.body.trim(),
    level: form.level,
    readingMinutes: Number(form.readingMinutes),
    sortOrder: Number(form.sortOrder),
    pathOrder: form.pathOrder.trim() ? Number(form.pathOrder) : null,
    appLink: optional(form.appLink),
    coverImageUrl: optional(form.coverImageUrl),
    coverCredit: optional(form.coverCredit),
  };
}

/**
 * A new or edited Academy lesson (T-114). A new lesson is saved as a draft;
 * an edit keeps the lesson's status and is made on the version the form was
 * opened from, so a lesson changed meanwhile is refused as an edit conflict
 * (ACADEMY_EDIT_CONFLICT) rather than overwritten; the Admin reloads it.
 */
export function AdminAcademyEditorPage() {
  const { articleId } = useParams();
  return articleId ? <EditLesson id={articleId} /> : <Editor />;
}

function Frame({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl">{children}</div>;
}

function EditLesson({ id }: { id: string }) {
  const copy = useCopy();
  const lesson = useAdminLesson(id);
  const [opened, setOpened] = useState(0);
  if (lesson.isPending)
    return (
      <Frame>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </Frame>
    );
  if (lesson.isError)
    return (
      <Frame>
        <ErrorState
          message={academyAdminErrorText(copy, lesson.error)}
          onRetry={() => void lesson.refetch()}
        />
      </Frame>
    );
  return (
    <Editor
      key={opened}
      lesson={lesson.data}
      onReload={async () => {
        await lesson.refetch();
        setOpened((n) => n + 1);
      }}
    />
  );
}

function Editor({
  lesson,
  onReload,
}: {
  lesson?: AdminAcademyArticle;
  onReload?: () => Promise<void>;
}) {
  const copy = useCopy();
  const t = copy.academyAdmin;
  const navigate = useNavigate();
  const { show } = useToast();
  const topics = useAdminTopics();
  const save = useSaveLesson();
  // The version the form was opened from: a refetch must not move it.
  const [base] = useState(() =>
    lesson ? { id: lesson.id, version: lesson.version } : null,
  );
  const [form, setForm] = useState<Form>(() =>
    lesson ? formOf(lesson) : EMPTY,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const summaryId = useId();
  const top = useRef<HTMLDivElement>(null);
  // A refusal is shown above the form: bring it into view.
  useEffect(() => {
    if (conflict || failure)
      top.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [conflict, failure]);
  const bodyId = useId();

  const set =
    (field: Field) =>
    (value: string): void => {
      setForm((f) => ({ ...f, [field]: value }));
      setErrors((e) => {
        const rest = { ...e };
        delete rest[field];
        return rest;
      });
    };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    setConflict(false);
    const found = validate(t, form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const result = await save.run(draftOf(form), base);
    if (result.status === 'success') {
      show({ tone: 'success', message: lesson ? t.saved : t.created });
      navigate(LIST);
      return;
    }
    if (result.status !== 'error') return;
    const problem = academyAdminProblem(result.error);
    if (problem.code === 'ACADEMY_EDIT_CONFLICT') {
      setConflict(true);
      return;
    }
    if (problem.code === 'ACADEMY_SLUG_TAKEN') {
      setErrors({ slug: t.slugTaken });
      return;
    }
    if (problem.code === 'ACADEMY_PATH_ORDER_TAKEN') {
      setErrors({ pathOrder: t.pathOrderTaken });
      return;
    }
    const fields = problem.fields.filter((f): f is Field => f in EMPTY);
    if (fields.length > 0) {
      const next: Errors = {};
      for (const f of fields)
        next[f] =
          f === 'slug'
            ? t.slugInvalid
            : formatCopy(t.required, { field: labelOf(t, f).toLowerCase() });
      setErrors(next);
      return;
    }
    setFailure(academyAdminErrorText(copy, result.error));
  }

  const area = (
    field: 'summary' | 'body',
    id: string,
    rows: number,
    hint: string,
  ) => (
    <div>
      <label htmlFor={id} className={fieldLabelClass}>
        {labelOf(t, field)}
      </label>
      <textarea
        id={id}
        rows={rows}
        value={form[field]}
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={id + '-note'}
        onChange={(e) => set(field)(e.target.value)}
        className={classNames(
          fieldControlClass,
          'resize-y',
          field === 'body' && 'font-mono text-xs',
        )}
      />
      <span
        id={id + '-note'}
        className={errors[field] ? fieldErrorClass : fieldHintClass}
      >
        {errors[field] ?? hint}
      </span>
    </div>
  );

  return (
    <Frame>
      <Link
        to={LIST}
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted no-underline hover:text-fg-2"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        {t.back}
      </Link>
      <PageHeader
        title={lesson ? t.editTitle : t.newTitle}
        description={t.formSubtitle}
        {...(lesson
          ? {
              actions: (
                <Badge tone={lessonTone[lesson.status]} withDot>
                  {formatCopy(t.status, {
                    status: t[`status${lesson.status}`],
                  })}
                </Badge>
              ),
            }
          : {})}
      />
      <div ref={top} />
      {conflict && (
        <Alert tone="warning" title={t.editConflict} className="mb-4">
          {onReload && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => void onReload()}
            >
              {t.reload}
            </Button>
          )}
        </Alert>
      )}
      {failure && <Alert tone="danger" title={failure} className="mb-4" />}
      <Card padding="lg">
        <form
          noValidate
          onSubmit={(e) => void submit(e)}
          className="grid gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label={t.topic}
              value={form.topic}
              error={errors.topic}
              onChange={(e) => set('topic')(e.target.value)}
            >
              <option value="">{t.topicPick}</option>
              {topics.data?.map((topic) => (
                <option key={topic.id} value={topic.slug}>
                  {topic.name}
                </option>
              ))}
            </Select>
            <Select
              label={t.level}
              value={form.level}
              onChange={(e) => set('level')(e.target.value)}
            >
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {t[`level${level}`]}
                </option>
              ))}
            </Select>
          </div>
          <Input
            label={t.lessonTitle}
            value={form.title}
            maxLength={200}
            error={errors.title}
            onChange={(e) => set('title')(e.target.value)}
          />
          <Input
            label={t.slug}
            value={form.slug}
            error={errors.slug}
            hint={t.slugHint}
            onChange={(e) => set('slug')(e.target.value)}
          />
          {area('summary', summaryId, 3, t.summaryHint)}
          {area('body', bodyId, 14, t.bodyHint)}
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label={t.readingMinutes}
              inputMode="numeric"
              value={form.readingMinutes}
              error={errors.readingMinutes}
              onChange={(e) => set('readingMinutes')(e.target.value)}
            />
            <Input
              label={t.sortOrder}
              inputMode="numeric"
              value={form.sortOrder}
              error={errors.sortOrder}
              onChange={(e) => set('sortOrder')(e.target.value)}
            />
            <Input
              label={t.pathOrder}
              inputMode="numeric"
              value={form.pathOrder}
              error={errors.pathOrder}
              hint={t.pathOrderHint}
              onChange={(e) => set('pathOrder')(e.target.value)}
            />
          </div>
          <Input
            label={t.appLink}
            value={form.appLink}
            error={errors.appLink}
            hint={t.appLinkHint}
            onChange={(e) => set('appLink')(e.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t.coverImageUrl}
              value={form.coverImageUrl}
              error={errors.coverImageUrl}
              hint={t.coverImageUrlHint}
              onChange={(e) => set('coverImageUrl')(e.target.value)}
            />
            <Input
              label={t.coverCredit}
              value={form.coverCredit}
              maxLength={200}
              onChange={(e) => set('coverCredit')(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => navigate(LIST)}>
              {t.cancel}
            </Button>
            <Button type="submit" disabled={save.pending}>
              {lesson ? t.save : t.saveDraft}
            </Button>
          </div>
        </form>
      </Card>
    </Frame>
  );
}
