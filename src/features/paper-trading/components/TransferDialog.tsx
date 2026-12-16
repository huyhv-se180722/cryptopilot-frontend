import { useRef, useState, type FormEvent } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { FormNotice } from '../../../components/feedback/FormNotice';
import { Dialog } from '../../../components/ui/Dialog';
import { IconButton } from '../../../components/ui/IconButton';
import { DecimalInput } from '../../../components/ui/DecimalInput';
import { buttonClassName } from '../../../components/ui/button-styles';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import type { PaperWalletType } from '../../../types/domain';
import { groupThousands, trimDecimal } from '../../../utils/decimal-format';
import {
  compare,
  isPlainDecimal,
  isPositive,
  toStep,
} from '../../../utils/decimal-math';
import { useFuturesAccount } from '../../futures-trading/hooks/use-futures';
import { usePaperActions, usePaperWallet } from '../hooks/use-paper-orders';

const other = (wallet: PaperWalletType): PaperWalletType =>
  wallet === 'SPOT' ? 'FUTURES' : 'SPOT';

/**
 * What may leave the wallet: its free USDT, and out of Futures also at most
 * the account's maxWithdrawAmount, which the backend checks (TR-18). Unknown
 * yet, nothing may leave Futures.
 */
function limitOf(
  from: PaperWalletType,
  walletFree: string,
  withdrawable: string | undefined,
): string {
  if (from === 'SPOT') return walletFree;
  if (withdrawable === undefined || compare(withdrawable, '0') <= 0) return '0';
  return compare(withdrawable, walletFree) < 0 ? withdrawable : walletFree;
}

/**
 * Transfer USDT between the demo Spot and Futures wallets (TR-04, the
 * exchange's transfer dialog): from / to with a swap, the amount with
 * Max, checked against what may leave the wallet: the free Spot balance,
 * or the Futures account's maxWithdrawAmount (TR-18: margin in use and
 * unrealized profit stay), as the backend checks it. The idempotency key is kept
 * when the same transfer is sent again after a failure.
 */
export function TransferDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = useCopy();
  const p = copy.paper;
  const toast = useToast();
  const { transfer } = usePaperActions();
  const [from, setFrom] = useState<PaperWalletType>('SPOT');
  const [amount, setAmount] = useState('');
  const [shown, setShown] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const sent = useRef<{ key: string; id: string } | null>(null);
  const source = usePaperWallet(from);
  const futures = useFuturesAccount(open && from === 'FUTURES');
  const walletFree =
    source.data?.balances.find((balance) => balance.asset === 'USDT')?.free ??
    '0';
  const free = limitOf(from, walletFree, futures.data?.maxWithdrawAmount);
  /**
   * Max was the last thing to set the amount. Out of Futures the limit moves
   * with the mark price, so Max is read again when the transfer is sent.
   */
  const maxed = useRef(false);

  const trimmed = amount.trim();
  const problem =
    trimmed === ''
      ? p.errRequired
      : !isPlainDecimal(trimmed) || !isPositive(trimmed)
        ? p.errInvalid
        : compare(trimmed, free) > 0
          ? p.errInsufficient
          : null;

  const close = () => {
    setAmount('');
    maxed.current = false;
    setShown(false);
    setNotice(null);
    sent.current = null;
    onOpenChange(false);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setShown(true);
    let value: string;
    if (from === 'FUTURES') {
      // The limit as it is now: unrealized PnL has moved it since it was read.
      const fresh = await futures.refetch();
      const limit = limitOf(
        from,
        walletFree,
        fresh.data?.maxWithdrawAmount ?? undefined,
      );
      if (maxed.current) {
        value = toStep(limit, '0.01', 'down');
        setAmount(trimDecimal(value, 0));
        if (!isPositive(value)) return;
      } else {
        if (problem) return;
        if (compare(trimmed, limit) > 0) return;
        value = toStep(trimmed, '0.00000001', 'down');
      }
    } else {
      if (problem) return;
      value = toStep(trimmed, '0.00000001', 'down');
    }
    const key = `${from}:${value}`;
    if (sent.current?.key !== key)
      sent.current = { key, id: 'web-' + crypto.randomUUID() };
    const result = await transfer.run(from, value, sent.current.id);
    if (result.status === 'success') {
      toast.show({
        tone: 'success',
        message: formatCopy(p.transferDone, {
          amount: groupThousands(trimDecimal(value, 0)),
          wallet: (from === 'SPOT'
            ? p.walletFUTURES
            : p.walletSPOT
          ).toLowerCase(),
        }),
      });
      close();
    } else if (result.status === 'error') {
      const short =
        problemOf(result.error)?.code === 'PAPER_INSUFFICIENT_BALANCE';
      // The limit moved: show the one that holds now.
      if (short && from === 'FUTURES') void futures.refetch();
      setNotice(short ? p.insufficientServer : errorText(copy, result.error));
    }
  }

  const label = (wallet: PaperWalletType) =>
    wallet === 'SPOT' ? p.walletSPOT : p.walletFUTURES;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={p.transferTitle}
      size="sm"
    >
      <form noValidate onSubmit={(event) => void submit(event)}>
        <div className="mb-4 flex items-end gap-2">
          <div className="flex-1">
            <span className="mb-1 block text-xs text-muted-dim">
              {p.transferFrom}
            </span>
            <span className="block rounded-lg border border-line bg-raised px-3 py-2 text-sm text-fg">
              {label(from)}
            </span>
          </div>
          <IconButton
            label={p.transferSwap}
            icon={<ArrowLeftRight size={15} aria-hidden="true" />}
            onClick={() => {
              setFrom(other(from));
              setNotice(null);
              maxed.current = false;
            }}
          />
          <div className="flex-1">
            <span className="mb-1 block text-xs text-muted-dim">
              {p.transferTo}
            </span>
            <span className="block rounded-lg border border-line bg-raised px-3 py-2 text-sm text-fg">
              {label(other(from))}
            </span>
          </div>
        </div>
        <div className="flex items-end gap-2">
          <DecimalInput
            className="flex-1"
            label={p.transferAmount}
            autoComplete="off"
            value={amount}
            // Two digits, rounded down: never more than is free.
            hint={`${p.available}: ${groupThousands(toStep(free, '0.01', 'down'))} USDT`}
            error={shown && problem ? problem : undefined}
            onValueChange={(value) => {
              setAmount(value);
              setNotice(null);
              maxed.current = false;
            }}
          />
          <button
            type="button"
            className={buttonClassName('secondary', 'md', 'mb-5')}
            onClick={() => {
              // Out of Futures two digits, rounded down: the limit moves.
              setAmount(
                trimDecimal(
                  from === 'FUTURES' ? toStep(free, '0.01', 'down') : free,
                  0,
                ),
              );
              setNotice(null);
              maxed.current = true;
            }}
          >
            {p.transferMax}
          </button>
        </div>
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
            type="submit"
            disabled={transfer.pending}
            className={buttonClassName('primary', 'md')}
          >
            {p.transferSubmit}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
