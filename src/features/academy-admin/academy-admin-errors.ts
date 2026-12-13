import type { Copy } from '../../i18n/locales/en';
import { errorText } from '../../i18n/messages';
import { CoverUploadError } from '../../services/api/academy-admin';
import { problemOf } from '../../services/api/errors';

/**
 * Text for a failure of the Academy console. Its conflicts all borrow
 * MSG43, so the stable code says which sentence it really is; anything else
 * is the shared text.
 */
export function academyAdminErrorText(copy: Copy, error: unknown): string {
  const t = copy.academyAdmin;
  if (error instanceof CoverUploadError)
    return error.reason === 'format'
      ? t.coverFormat
      : error.reason === 'size'
        ? t.coverSize
        : t.coverFailed;
  switch (problemOf(error)?.code) {
    case 'MEDIA_STORAGE_UNAVAILABLE':
      return t.coverUnavailable;
    case 'ACADEMY_SLUG_TAKEN':
      return t.slugTaken;
    case 'ACADEMY_PATH_ORDER_TAKEN':
      return t.pathOrderTaken;
    case 'ACADEMY_ARTICLE_PUBLISHED':
      return t.publishedNoDelete;
    case 'ACADEMY_TOPIC_IN_USE':
      return t.topicInUse;
    case 'ACADEMY_EDIT_CONFLICT':
      return t.editConflict;
    default:
      return errorText(copy, error);
  }
}

/** The backend's stable code and the fields it refused, if any. */
export function academyAdminProblem(error: unknown): {
  code: string | undefined;
  fields: readonly string[];
} {
  const problem = problemOf(error);
  return {
    code: problem?.code,
    fields: Object.keys(problem?.fieldErrors ?? {}),
  };
}
