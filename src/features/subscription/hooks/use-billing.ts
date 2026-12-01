import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useMutation } from '../../../hooks/use-mutation';
import { useServices } from '../../../hooks/use-services';
import { usePlanTier } from '../../../hooks/use-entitlement';
import type {
  PaymentGatewayCode,
  PlanTier,
  SubscriptionOrder,
} from '../../../types/domain';

export const BILLING_KEY = ['billing'] as const;
/** SCR-31 asks for the result this often, for at most `POLL_LIMIT_MS`. */
export const POLL_EVERY_MS = 5_000;
export const POLL_LIMIT_MS = 120_000;

export function usePackages() {
  const { subscription } = useServices();
  return useQuery({
    queryKey: [...BILLING_KEY, 'packages'],
    queryFn: ({ signal }) => subscription.packages(signal),
  });
}

export function useGateways() {
  const { subscription } = useServices();
  return useQuery({
    queryKey: [...BILLING_KEY, 'gateways'],
    queryFn: ({ signal }) => subscription.gateways(signal),
  });
}

export function useCurrentSubscription() {
  const { subscription } = useServices();
  return useQuery({
    queryKey: [...BILLING_KEY, 'current'],
    queryFn: ({ signal }) => subscription.current(signal),
  });
}

/**
 * The plan the Trader holds, for messages that name it (MSG27): the
 * session's when it reports one, else `GET billing/subscription`, which
 * answers FREE for an account that never subscribed (R1-02). FREE while
 * neither is known: never an empty plan name.
 */
export function useHeldTier(): PlanTier {
  const fromSession = usePlanTier();
  const current = useCurrentSubscription();
  return fromSession ?? current.data?.tier ?? 'FREE';
}

export function useOrders(page: number, pageSize: number) {
  const { subscription } = useServices();
  return useQuery({
    queryKey: [...BILLING_KEY, 'orders', page, pageSize],
    queryFn: ({ signal }) => subscription.orders({ page, pageSize }, signal),
  });
}

/**
 * One order, read again every 5 s while it is PENDING and `polling` holds
 * (SCR-31); a settled order is not asked for again. When the Trader
 * `cancelled` the gateway's page, the order is cancelled instead of read
 * (DS-04b): the backend confirms it with the gateway and returns the order.
 */
export function useOrder(
  orderCode: string | null,
  polling: boolean,
  cancelled = false,
) {
  const { subscription } = useServices();
  return useQuery({
    queryKey: [...BILLING_KEY, 'order', orderCode, cancelled],
    queryFn: ({ signal }) =>
      cancelled
        ? subscription.cancelOrder(orderCode ?? '')
        : subscription.order(orderCode ?? '', signal),
    enabled: orderCode !== null && orderCode !== '',
    refetchOnWindowFocus: !cancelled,
    refetchInterval: (query) =>
      polling && isOpen(query.state.data) ? POLL_EVERY_MS : false,
  });
}

function isOpen(order: SubscriptionOrder | undefined) {
  return order === undefined || order.status === 'PENDING';
}

export function useQuote() {
  const { subscription } = useServices();
  return useMutation(
    useCallback((code: string) => subscription.quote(code), [subscription]),
  );
}

export function useCreateOrder() {
  const { subscription } = useServices();
  return useMutation(
    useCallback(
      (code: string, gateway: PaymentGatewayCode) =>
        subscription.createOrder(code, gateway),
      [subscription],
    ),
  );
}
