import { useQuery } from '@tanstack/react-query';
import { useServices } from '../../../hooks/use-services';

const ACCOUNT_KEY = ['paper', 'account'] as const;

/**
 * The Trader's paper account, opened on entering the trading screens as
 * the backend expects (TR-04: idempotent, so a repeat is harmless). The
 * account never changes on its own, so it is read once per session. The
 * call writes, so it is never cancelled half way (no abort signal).
 */
export function usePaperAccount() {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: ACCOUNT_KEY,
    queryFn: () => paperTrading.openAccount(),
    staleTime: Infinity,
  });
}

/**
 * Whether a trading screen has opened the account in this session; never
 * opens it, so the other screens can ask.
 */
export function usePaperAccountOpened(): boolean {
  const { paperTrading } = useServices();
  return useQuery({
    queryKey: ACCOUNT_KEY,
    queryFn: () => paperTrading.openAccount(),
    staleTime: Infinity,
    enabled: false,
  }).isSuccess;
}
