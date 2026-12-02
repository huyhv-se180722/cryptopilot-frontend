import { useState } from 'react';
import { fieldControlClass } from '../../../components/ui/field-styles';
import { useCopy } from '../../../hooks/use-copy';
import type { MarketType } from '../../../types/domain';
import { classNames } from '../../../utils/class-names';

const compact = classNames(fieldControlClass, 'h-9 py-0 text-xs');

/**
 * The coin and market of the feed (TC_FED_009, R1-06), the same `?coin=` and
 * `?market=` the coin list and the chips use. The coin applies on Enter or
 * when the field is left, so each keystroke is not a request; a leading `$`
 * and the case do not matter.
 */
export function FeedFilters({
  coin,
  market,
  onChange,
}: {
  coin: string;
  market: MarketType | '';
  onChange: (next: { coin?: string; market?: string }) => void;
}) {
  const copy = useCopy();
  const c = copy.community;
  const [typed, setTyped] = useState(coin);

  // The URL (a coin of the rail, a chip removed, back) wins over the field.
  const [seen, setSeen] = useState(coin);
  if (seen !== coin) {
    setSeen(coin);
    setTyped(coin);
  }

  const applyCoin = () => {
    const symbol = typed.trim().replace(/^\$/, '').toUpperCase();
    if (symbol !== coin) onChange({ coin: symbol });
  };

  return (
    <div
      role="search"
      aria-label={c.filtersLabel}
      className="mb-3 flex flex-wrap items-center gap-2"
    >
      {/* fieldControlClass is w-full: each control gets its width from a box. */}
      <span className="w-36">
        <input
          aria-label={c.coinFilter}
          placeholder={c.coinPlaceholder}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={applyCoin}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              applyCoin();
            }
          }}
          className={classNames(compact, 'uppercase placeholder:normal-case')}
        />
      </span>
      <span className="w-40">
        <select
          aria-label={c.marketFilter}
          value={market}
          onChange={(event) => onChange({ market: event.target.value })}
          className={compact}
        >
          <option value="">{c.marketAny}</option>
          <option value="spot">{c.marketSpot}</option>
          <option value="futures">{c.marketFutures}</option>
        </select>
      </span>
    </div>
  );
}
