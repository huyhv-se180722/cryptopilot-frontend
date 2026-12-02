import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useServices } from '../../../hooks/use-services';
import type { JournalQuery } from '../model/journal-view';

/** CR-04: the journal column shows 10 trades a page. */
export const JOURNAL_PAGE_SIZE = 10;

/**
 * How often the journal is read again while a trade is OPEN: an exit by
 * take profit, stop loss or liquidation is decided on the server and the
 * guide documents no push of it to the list (CR-09).
 */
export const JOURNAL_REFRESH_MS = 30_000;

/** The filters `GET /journal` takes (R1-05: source, period, result, strategy too). */
export type JournalFilter = JournalQuery;

/**
 * One page of the Trader's journal (SCR-20). The key sits under the plan
 * list's, so every save, activation or close of a plan, which invalidates
 * `['plans', 'list']`, reads the journal again too.
 */
export function useJournal(filter: JournalFilter) {
  const { journal } = useServices();
  return useQuery({
    queryKey: ['plans', 'list', 'journal', filter],
    queryFn: ({ signal }) =>
      journal.list({ ...filter, pageSize: JOURNAL_PAGE_SIZE }, signal),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.items.some((trade) => trade.status === 'OPEN')
        ? JOURNAL_REFRESH_MS
        : false,
  });
}
