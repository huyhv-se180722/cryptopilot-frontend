import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMutation } from '../../../hooks/use-mutation';
import { useServices } from '../../../hooks/use-services';
import type { AiConfigurationDraft } from '../../../types/domain';

const CONFIGURATIONS_KEY = ['ai-admin', 'configurations'] as const;

/** Every AI configuration version, the newest first (SCR-42). */
export function useAiConfigurations() {
  const { aiAdmin } = useServices();
  return useQuery({
    queryKey: CONFIGURATIONS_KEY,
    queryFn: ({ signal }) => aiAdmin.list(signal),
  });
}

/**
 * Updates the AI chat (UC-50): the change is saved as a new version and
 * made the active one at once, so every new question uses it. The backend
 * keeps the earlier versions and audits both steps (BR-57); the page shows
 * only the active one.
 */
export function useUpdateAiConfiguration() {
  const { aiAdmin } = useServices();
  const client = useQueryClient();
  return useMutation(
    useCallback(
      async (draft: AiConfigurationDraft) => {
        try {
          const created = await aiAdmin.create(draft);
          return await aiAdmin.activate(created.id);
        } finally {
          await client.invalidateQueries({ queryKey: CONFIGURATIONS_KEY });
        }
      },
      [aiAdmin, client],
    ),
  );
}

/**
 * The AI Service's keys with what each spent (SCR-42, UC-50). Read again
 * every minute while the page is open, and on demand.
 */
export function useAiKeys() {
  const { aiAdmin } = useServices();
  return useQuery({
    queryKey: ['ai-admin', 'keys'] as const,
    queryFn: ({ signal }) => aiAdmin.keys(signal),
    refetchInterval: 60_000,
  });
}
