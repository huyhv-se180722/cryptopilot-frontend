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
import type { PaperWalletType } from '../../../types/domain';
import { usePaperActions, useResetQuota } from '../hooks/use-paper-orders';

/**
 * Reset one demo wallet to its opening funds (D-86, Q-T5 revised; the
 * exchange's Demo Trading resets the Spot and the Futures account each on
 * its own). Shows the resets left in the paid period; FREE is pointed at
 * the plans. The server refuses while the wallet has a working order or
 * the Futures wallet an open position, and the dialog says which.
 */
export function ResetWalletDialog({
  open,
  wallet,
  onOpenChange,
}: {
  open: boolean;
  wallet: PaperWalletType;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useCopy();
  const p = copy.paper;
  const toast = useToast();
  const { reset } = usePaperActions();
  const quota = useResetQuota(open);
  const [notice, setNotice] = useState<string | null>(null);
  const name = wallet === 'SPOT' ? p.walletSPOT : p.walletFUTURES;
  const free = quota.data?.allowed === 0;
  const usedUp =
    !!quota.data && quota.data.allowed > 0 && quota.data.remaining === 0;

  const close = () => {
    setNotice(null);
    onOpenChange(false);
  };

  async function submit() {
    const result = await reset.run(wallet);
    if (result.status === 'success') {
      toast.show({
        tone: 'success',
        message: formatCopy(p.resetDone, { wallet: name }),
      });
      close();
    } else if (result.status === 'error') {
      const code = problemOf(result.error)?.code;
      setNotice(
        code === 'PAPER_RESET_OPEN_ORDERS'
          ? p.resetOpenOrders
          : code === 'PAPER_RESET_OPEN_POSITIONS'
            ? p.resetOpenPositions
            : code === 'PAPER_RESET_LIMIT_REACHED'
              ? p.resetLimit
              : code === 'PLAN_FEATURE_NOT_INCLUDED'
                ? p.resetFree
                : errorText(copy, result.error),
      );
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={formatCopy(p.resetTitle, { wallet: name.toLowerCase() })}
      size="sm"
    >
      <p className="mb-2 text-sm text-fg">
        {formatCopy(p.resetIntro, { wallet: name })}
      </p>
      <p className="mb-3 text-xs text-muted-dim">{p.resetBlocked}</p>
      {quota.data &&
        (free ? (
          <FormNotice tone="info">
            {p.resetFree}{' '}
            <Link to="/subscription" onClick={close}>
              {p.resetSeePlans}
            </Link>
          </FormNotice>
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
          disabled={reset.pending || !quota.data || free || usedUp}
          className={buttonClassName('danger', 'md')}
          onClick={() => void submit()}
        >
          {p.resetSubmit}
        </button>
      </div>
    </Dialog>
  );
}
