import type { AcademyArticleStatus } from '../../types/domain';

/** The badge tone of a lesson's status. */
export const lessonTone = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  HIDDEN: 'warning',
} as const satisfies Record<AcademyArticleStatus, string>;
