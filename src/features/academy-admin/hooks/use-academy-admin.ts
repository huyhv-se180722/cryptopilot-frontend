import { useCallback } from 'react';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useMutation } from '../../../hooks/use-mutation';
import { useServices } from '../../../hooks/use-services';
import type {
  AcademyArticleDraft,
  AcademyArticleStatus,
} from '../../../types/domain';

const KEY = ['academy-admin'] as const;
/** The readers' Academy pages read again after a change. */
const READER_KEY = ['academy'] as const;
export const LESSONS_PAGE_SIZE = 20;

/** The lessons of the console, any status, the latest change first. */
export function useAdminLessons(
  status: AcademyArticleStatus | null,
  page: number,
) {
  const { academyAdmin } = useServices();
  return useQuery({
    queryKey: [...KEY, 'lessons', status, page],
    queryFn: ({ signal }) =>
      academyAdmin.articles(
        {
          ...(status ? { status } : {}),
          page,
          pageSize: LESSONS_PAGE_SIZE,
        },
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

/**
 * One lesson for the editor, whatever its status. Never kept once the
 * editor closes: an edit is made on the version the form opened from, and a
 * cached copy, older than a save, publish or hide made since, would open the
 * form on a stale version and the next save would be refused as an edit
 * conflict (ACADEMY_EDIT_CONFLICT) though nobody else changed the lesson.
 */
export function useAdminLesson(id: string | null) {
  const { academyAdmin } = useServices();
  return useQuery({
    queryKey: [...KEY, 'lesson', id],
    enabled: id !== null,
    queryFn: ({ signal }) => academyAdmin.article(id ?? '', signal),
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
}

/** Every topic with its number of lessons. */
export function useAdminTopics() {
  const { academyAdmin } = useServices();
  return useQuery({
    queryKey: [...KEY, 'topics'],
    queryFn: ({ signal }) => academyAdmin.topics(signal),
  });
}

function useRefresh() {
  const client = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: KEY }),
        client.invalidateQueries({ queryKey: READER_KEY }),
      ]),
    [client],
  );
}

export type LessonAction = 'publish' | 'hide' | 'remove';

/** Publish, hide or delete a lesson; the lists read again after. */
export function useLessonAction() {
  const { academyAdmin } = useServices();
  const refresh = useRefresh();
  return useMutation(
    useCallback(
      async (action: LessonAction, id: string) => {
        if (action === 'publish') await academyAdmin.publish(id);
        else if (action === 'hide') await academyAdmin.hide(id);
        else await academyAdmin.remove(id);
        await refresh();
      },
      [academyAdmin, refresh],
    ),
  );
}

/** A new lesson (a draft), or an edit made on the version it names. */
export function useSaveLesson() {
  const { academyAdmin } = useServices();
  const refresh = useRefresh();
  return useMutation(
    useCallback(
      async (
        draft: AcademyArticleDraft,
        existing: { id: string; version: number } | null,
      ) => {
        const saved = existing
          ? await academyAdmin.update(existing.id, draft, existing.version)
          : await academyAdmin.create(draft);
        await refresh();
        return saved;
      },
      [academyAdmin, refresh],
    ),
  );
}

/** Deletes a topic that holds no lessons. */
export function useRemoveTopic() {
  const { academyAdmin } = useServices();
  const refresh = useRefresh();
  return useMutation(
    useCallback(
      async (id: string) => {
        await academyAdmin.removeTopic(id);
        await refresh();
      },
      [academyAdmin, refresh],
    ),
  );
}

/** Uploads a cover photo and gives its address; nothing is saved yet. */
export function useUploadCover() {
  const { academyAdmin } = useServices();
  return useMutation(
    useCallback(
      (file: File, onProgress?: (share: number) => void) =>
        academyAdmin.uploadCover(file, onProgress),
      [academyAdmin],
    ),
  );
}
