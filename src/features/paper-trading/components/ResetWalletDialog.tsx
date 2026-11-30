import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FormNotice } from '../../../components/feedback/FormNotice';
import { Dialog } from '../../../components/ui/Dialog';
import { buttonClassName } from '../../../components/ui/button-styles';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import { usePaperActions, useResetQuota } from '../hooks/use-paper-orders';

/**
 * Reset both demo wallets, Spot and Futures, to their opening funds in one
 * go (D-86, Q-T5 revised), counted once. Shows the resets left in the paid
 * period; FREE is pointed at the plans. The server refuses, with neither
 * wallet changed, while either wallet has a working order or the Futures
 * wallet an open position, and the dialog names the wallet.
 */
export function ResetWalletDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useCopy();
  const p = copy.paper;
  const toast = useToast();
  const { reset } = usePaperActions();
  const quota = useResetQuota(open);
  const [notice, setNotice] = useState<string | null>(null);
  const free = quota.data?.tier === 'FREE';
  // A paid tier granted without a payment has no paid period to count resets in.
  const noPeriod = !!quota.data && !free && quota.data.allowed === 0;
  const usedUp =
    !!quota.data && quota.data.allowed > 0 && quota.data.remaining === 0;

  const close = () => {
    setNotice(null);
    onOpenChange(false);
  };

  async function submit() {
    const result = await reset.run();
    if (result.status === 'success') {
      toast.show({ tone: 'success', message: p.resetDone });
      close();
    } else if (result.status === 'error') {
      const problem = problemOf(result.error);
      const code = problem?.code;
      const wallet =
        problem?.messageArgs[0] === 'FUTURES' ? p.walletFUTURES : p.walletSPOT;
      setNotice(
        code === 'PAPER_RESET_OPEN_ORDERS'
          ? formatCopy(p.resetOpenOrders, { wallet })
          : code === 'PAPER_RESET_OPEN_POSITIONS'
            ? p.resetOpenPositions
            : code === 'PAPER_RESET_LIMIT_REACHED'
              ? p.resetLimit
              : code === 'PLAN_FEATURE_NOT_INCLUDED'
                ? p.resetFree
                : code === 'PAPER_RESET_NO_PAID_PERIOD'
                  ? p.resetNoPeriod
                  : errorText(copy, result.error),
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={p.resetTitle}
      size="sm"
    >
      <p className="mb-2 text-sm text-fg">{p.resetIntro}</p>
      <p className="mb-3 text-xs text-muted-dim">{p.resetBlocked}</p>
      {quota.data &&
        (free ? (
          <FormNotice tone="info">
            {p.resetFree}{' '}
            <Link to="/subscription" onClick={close}>
              {p.resetSeePlans}
            </Link>
          </FormNotice>
        ) : noPeriod ? (
          <FormNotice tone="info">{p.resetNoPeriod}</FormNotice>
        ) : (
          <p
            className="mb-3 text-sm font-medium text-fg"
            data-testid="reset-left"
          >
            {formatCopy(p.resetLeft, {
              remaining: String(quota.data.remaining),
              allowed: String(quota.data.allowed),
            })}
          </p>
        ))}
      {notice && <FormNotice tone="error">{notice}</FormNotice>}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className={buttonClassName('secondary', 'md')}
          onClick={close}
        >
          {copy.common.cancel}
        </button>
        <button
          type="button"
          disabled={reset.pending || !quota.data || free || noPeriod || usedUp}
          className={buttonClassName('danger', 'md')}
          onClick={() => void submit()}
        >
          {p.resetSubmit}
        </button>
      </div>
    </Dialog>
  );
}
