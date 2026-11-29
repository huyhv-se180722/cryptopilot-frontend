import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Lock, Play, Save } from 'lucide-react';
import { Alert as Banner } from '../../../components/feedback/States';
import { Button } from '../../../components/ui/Button';
import { classNames } from '../../../utils/class-names';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { NumericText } from '../../../components/ui/NumericText';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import {
  fieldControlClass,
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from '../../../components/ui/field-styles';
import { buttonClassName } from '../../../components/ui/button-styles';
import { useCopy } from '../../../hooks/use-copy';
import { useFeature } from '../../../hooks/use-entitlement';
import { useToast } from '../../../hooks/use-toast';
import { errorText, messageText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import type {
  Decimal,
  MarketPair,
  MarketType,
  PlanEntryType,
  PlanTimeframe,
  TradingPlan,
} from '../../../types/domain';
import { pairLabel } from '../../../utils/pair-label';
import type { ChartPriceLine } from '../../chart/components/AnalysisChart';
import { useLiveTicker } from '../../analysis/hooks/use-live-ticker';
import { usePlanCalculation, useSavePlan } from '../hooks/use-plan-editor';
import { Panel, PlanSnapshotRows, PlanWarningsPanel } from './PlanDetailPanels';
import { EntryDeviationDialog } from './EntryDeviationDialog';
import {
  entryDeviationOf,
  entryDeviationRefusedText,
  planFieldErrorText,
} from './plan-errors';
import { planAmount, planPrice, shownExpectedFill } from './plan-format';
import { priceLines } from './plan-lines';
import {
  EMPTY_PLAN_DRAFT,
  NOTE_MAX,
  PLAN_TIMEFRAMES,
  draftOfPlan,
  drawablePrice,
  pricedEntry,
  serverFieldError,
  toInputs,
  type PlanDraft,
  type PlanField,
} from './plan-form';

const FIELDS: readonly PlanField[] = [
  'direction',
  'entryPrice',
  'stopLoss',
  'takeProfit',
  'riskPercent',
  'leverage',
  'expiresAt',
  'note',
  'invalidationPrice',
  'maxEntryDeviationR',
  'analysisTimeframe',
];

/** The entry types of a plan; the engine triggers STOP entries (TP-B). */
const ENTRY_TYPES: readonly PlanEntryType[] = ['LIMIT', 'MARKET', 'STOP'];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-line bg-surface p-4">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden="true" className="mb-3 text-xs font-semibold text-muted-x">
        {title}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** What the editor works on: a DRAFT, or a new plan on a pair of a list. */
export type PlanEditorTarget =
  | {
      mode: 'edit';
      plan: TradingPlan;
      /** The plan's pair from the market lists; undefined when not known. */
      pair: MarketPair | undefined;
    }
  | {
      mode: 'create';
      /** The pairs a new plan can be on, by market (by the id of the list). */
      pairs: Readonly<Record<MarketType, readonly MarketPair[]>>;
      /** The market to start on, e.g. the analysis screen's. */
      market: MarketType;
      /** The pair to start on, e.g. the analysis screen's. */
      pairId: string | null;
      /**
       * The analysis timeframe of the Trader's trading style (D-112); null
       * when the profile could not be read, the server then chooses it.
       */
      timeframe: PlanTimeframe | null;
    };

/**
 * SCR-17 (SRS 3.5.1): a new plan (UC-16) or a DRAFT (UC-17, BR-32). The
 * inputs on the left, under the chart of the pair with the entry, stop loss
 * and take profit as typed; on the right the risk panel recalculated by the
 * server as the Trader types (BR-23…BR-27), the warnings with their severity
 * (MSG17), and Save as Draft (MSG14) or Save and Activate (MSG19; refused
 * with MSG18 or MSG27, nothing saved). A new plan picks its pair from the
 * market list by id (FEQ-01); a DRAFT's pair is fixed. Plan validity
 * (D-111, D-112): a STOP entry for breakouts, an invalidation price for a waiting LIMIT or
 * STOP, the plan's own entry deviation limit and the
 * analysis timeframe, defaulted from the trading style. The capital is
 * the account's, read only: the profile's default capital sizes every plan
 * (D-121); without one the server refuses with MSG01 on it, shown here with
 * the way to Profile & Settings. The page draws the chart, given the pair
 * and the lines.
 */
export function PlanEditor({
  target,
  accountCapital,
  chart,
  futuresContext,
}: {
  target: PlanEditorTarget;
  /**
   * The profile's default capital; null when none is set, undefined when
   * the profile could not be read (the calculation then shows it).
   */
  accountCapital: Decimal | null | undefined;
  chart?: (pair: MarketPair, lines: readonly ChartPriceLine[]) => ReactNode;
  /** The prices and funding of a Futures pair, drawn by the page. */
  futuresContext?: (pair: MarketPair) => ReactNode;
}) {
  const copy = useCopy();
  const p = copy.plan;
  const navigate = useNavigate();
  const { show } = useToast();
  const plan = target.mode === 'edit' ? target.plan : null;
  // SRS 3.5.1: Futures plans are PRO and PREMIUM only (MSG29).
  const futuresLocked = useFeature('FUTURES_ANALYSIS') === 'locked';
  const [upsell, setUpsell] = useState(false);
  const startMarket: MarketType =
    target.mode === 'create' &&
    target.market === 'futures' &&
    !futuresLocked &&
    target.pairs.futures.length > 0
      ? 'futures'
      : 'spot';
  const [draft, setDraft] = useState<PlanDraft>(() =>
    plan
      ? draftOfPlan(plan)
      : {
          ...EMPTY_PLAN_DRAFT,
          market: startMarket,
          leverage: startMarket === 'futures' ? '1' : '',
          analysisTimeframe:
            target.mode === 'create' ? (target.timeframe ?? '') : '',
        },
  );
  const [chosenPairId, setChosenPairId] = useState(() =>
    target.mode === 'create'
      ? (target.pairs[startMarket].find((each) => each.pairId === target.pairId)
          ?.pairId ??
        target.pairs[startMarket][0]?.pairId ??
        '')
      : '',
  );
  const pairId = plan ? plan.pairId : chosenPairId;
  const choices =
    target.mode === 'create' ? target.pairs[draft.market] : undefined;
  const pair =
    target.mode === 'edit'
      ? target.pair
      : choices?.find((each) => each.pairId === chosenPairId);
  const [touched, setTouched] = useState<ReadonlySet<PlanField>>(new Set());
  // MSG51 of the last Save and Activate stays open until answered (T-113).
  const [deviationOpen, setDeviationOpen] = useState(false);
  const [now] = useState(() => Date.now());
  const checked = useMemo(() => toInputs(draft, now), [draft, now]);
  const calculation = usePlanCalculation(
    pairId,
    checked.ok && pairId ? checked.inputs : null,
  );
  const save = useSavePlan(plan?.id ?? null, pairId);

  const change = (patch: Partial<PlanDraft>, field?: PlanField) => {
    setDraft((current) => ({ ...current, ...patch }));
    if (field) setTouched((current) => new Set(current).add(field));
    save.reset();
  };

  /**
   * A new plan's market: the same coin on the other market when it is
   * listed there, else its first pair; Spot is long only, Futures starts
   * at 1x. A locked Futures says why instead (MSG29).
   */
  function chooseMarket(market: MarketType) {
    if (target.mode !== 'create' || market === draft.market) return;
    if (market === 'futures' && futuresLocked) {
      setUpsell(true);
      return;
    }
    setUpsell(false);
    const list = target.pairs[market];
    const symbol = pair?.symbol;
    setChosenPairId(
      (list.find((each) => each.symbol === symbol) ?? list[0])?.pairId ?? '',
    );
    change(
      market === 'spot'
        ? { market, direction: 'LONG', leverage: '' }
        : { market, leverage: draft.leverage || '1' },
      'direction',
    );
  }

  // Client errors once a field was changed (all of them after a save);
  // then the server's field errors of the last calculation or save.
  const saveProblem = problemOf(
    save.state.status === 'error' ? save.state.error : null,
  );
  const deviation = entryDeviationOf(
    save.state.status === 'error' ? save.state.error : null,
  );
  const serverFields = {
    ...calculation.fieldErrors,
    ...(saveProblem?.fieldErrors ?? {}),
  };
  const errorOf = (field: PlanField, label: string) => {
    const client = checked.ok ? undefined : checked.errors[field];
    const error =
      client && touched.has(field)
        ? client
        : !client && serverFields[field]
          ? serverFieldError(field, serverFields[field])
          : undefined;
    return error
      ? planFieldErrorText(copy, error, label, draft.direction)
      : undefined;
  };

  async function submit(activate: boolean, confirmDeviation = false) {
    setDeviationOpen(false);
    if (!checked.ok || !pairId) {
      setTouched(new Set(FIELDS));
      return;
    }
    const result = await save.run(checked.inputs, activate, confirmDeviation);
    if (result.status !== 'success') {
      setDeviationOpen(true);
      return;
    }
    show({
      tone: 'success',
      message: messageText(
        copy,
        result.data.status === 'DRAFT' ? 'MSG14' : 'MSG19',
      ),
    });
    navigate(`/plans/${result.data.id}`);
  }

  const futures = draft.market === 'futures';
  const priced = pricedEntry(draft.entryType);
  const stopEntry = draft.entryType === 'STOP';
  const result = calculation.data;
  const expectedFill = result
    ? shownExpectedFill(result.entryPrice, result.expectedFillPrice)
    : null;
  const blocked = result?.blocksActivation ?? plan?.blocksActivation ?? false;
  // The chart reads the candles of the plan's own market.
  const charted = pair && pair.market === draft.market ? pair : null;
  const lines = priceLines(
    {
      entry: priced
        ? drawablePrice(draft.entryPrice)
        : (result?.entryPrice ?? null),
      stopLoss: drawablePrice(draft.stopLoss),
      takeProfit: drawablePrice(draft.takeProfit),
      liquidation: futures
        ? (result?.snapshot.estimatedLiquidationPrice ?? null)
        : null,
      invalidation: priced ? drawablePrice(draft.invalidationPrice) : null,
    },
    {
      entry: stopEntry ? p.stopEntryPrice : p.colEntry,
      stopLoss: p.colStopLoss,
      takeProfit: p.colTakeProfit,
      liquidation: p.lineLiquidation,
      invalidation: p.invalidationPrice,
    },
  );
  const panelProblem = calculation.fieldErrors.quantity
    ? p.riskQuantity
    : calculation.fieldErrors.notional
      ? p.riskNotional
      : null;
  // The plan is not known up front (FEQ-02), so a Futures plan on FREE is
  // refused by the server: MSG29 with the plans, as the lock says it.
  const featureRefused =
    problemOf(calculation.error)?.code === 'PLAN_FEATURE_NOT_INCLUDED' ||
    saveProblem?.code === 'PLAN_FEATURE_NOT_INCLUDED';
  const calcFailed =
    calculation.isError &&
    !featureRefused &&
    Object.keys(calculation.fieldErrors).length === 0;
  const noteId = 'plan-note';
  const noteError = errorOf('note', p.note);

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit(false);
      }}
      noValidate
      className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_460px]"
    >
      {/* Below 1280 px the chart sits over the inputs with the risk panel
          beside them; from 1280 px the chart has the left column (kept in
          view while the form scrolls) and the inputs, the risk panel and
          the actions share the right one (T-142). */}
      {charted && chart && (
        <div className="min-w-0 lg:col-start-1 xl:sticky xl:top-4 xl:row-span-2 xl:self-start">
          {chart(charted, lines)}
        </div>
      )}
      <div
        className={classNames(
          'flex min-w-0 flex-col gap-4 lg:col-start-1',
          charted && chart && 'xl:col-start-2 xl:row-start-1',
        )}
      >
        <Section title={p.sectionPair}>
          <div>
            {target.mode === 'create' ? (
              <Select
                label={p.pairField}
                value={chosenPairId}
                onChange={(event) => {
                  setChosenPairId(event.target.value);
                  save.reset();
                }}
              >
                {(choices ?? []).map((each) => (
                  <option key={each.pairId} value={each.pairId}>
                    {pairLabel(each.symbol)}
                  </option>
                ))}
              </Select>
            ) : (
              <>
                <span className={fieldLabelClass}>{p.pairField}</span>
                {pair ? (
                  <p className="text-sm font-medium text-fg">
                    {pairLabel(pair.symbol)}
                  </p>
                ) : (
                  <p className="text-sm text-muted-x" title={p.pairUnknown}>
                    {copy.market.noValue}
                    <span className="sr-only"> {p.pairUnknown}</span>
                  </p>
                )}
              </>
            )}
          </div>
          {target.mode === 'create' ? (
            <fieldset>
              <legend className={fieldLabelClass}>{p.marketField}</legend>
              <SegmentedControl
                label={p.marketField}
                value={draft.market}
                onChange={chooseMarket}
                options={(['spot', 'futures'] as const)
                  .filter(
                    (market) =>
                      market === 'spot' || target.pairs.futures.length > 0,
                  )
                  .map((market) => ({
                    value: market,
                    label:
                      market === 'spot'
                        ? copy.market.spot
                        : copy.market.futures,
                    ...(market === 'futures' && futuresLocked
                      ? { icon: <Lock size={10} aria-hidden="true" /> }
                      : {}),
                  }))}
              />
            </fieldset>
          ) : (
            <div>
              <span className={fieldLabelClass}>{p.marketField}</span>
              <p className="text-sm font-medium text-fg">
                {futures ? copy.market.futures : copy.market.spot}
              </p>
            </div>
          )}
          {futures && charted && futuresContext && (
            <div className="sm:col-span-2">{futuresContext(charted)}</div>
          )}
          {(upsell || featureRefused) && (
            <div className="sm:col-span-2">
              <Banner
                tone="info"
                title={messageText(copy, 'MSG29', [], { plan: 'PRO' })}
              >
                <Link to="/subscription" className="font-medium">
                  {p.upgrade}
                </Link>
              </Banner>
            </div>
          )}
          <div className="sm:col-span-2">
            {futures ? (
              <fieldset>
                <legend className={fieldLabelClass}>{p.directionField}</legend>
                <SegmentedControl
                  label={p.directionField}
                  value={draft.direction}
                  onChange={(direction) => change({ direction }, 'direction')}
                  options={(['LONG', 'SHORT'] as const).map((value) => ({
                    value,
                    label: p[`direction${value}`],
                    tone: value === 'LONG' ? 'positive' : 'negative',
                  }))}
                />
              </fieldset>
            ) : (
              <>
                <span className={fieldLabelClass}>{p.directionField}</span>
                <p className="text-sm font-medium text-positive">
                  {p.directionLONG}
                </p>
                <span className={fieldHintClass}>{p.spotLongOnly}</span>
              </>
            )}
          </div>
          <div className="sm:col-span-2">
            <Select
              label={p.timeframeField}
              value={draft.analysisTimeframe}
              onChange={(event) =>
                change(
                  {
                    analysisTimeframe: event.target
                      .value as PlanDraft['analysisTimeframe'],
                  },
                  'analysisTimeframe',
                )
              }
              error={errorOf('analysisTimeframe', p.timeframeField)}
              aria-describedby="plan-timeframe-hint"
            >
              {draft.analysisTimeframe === '' && (
                <option value="">{p.timeframeStyle}</option>
              )}
              {PLAN_TIMEFRAMES.map((timeframe) => (
                <option key={timeframe} value={timeframe}>
                  {timeframe}
                </option>
              ))}
            </Select>
            <span id="plan-timeframe-hint" className={fieldHintClass}>
              {p.timeframeHint}
            </span>
          </div>
        </Section>

        <Section title={p.sectionEntry}>
          <fieldset className="sm:col-span-2">
            <legend className={fieldLabelClass}>{p.entryType}</legend>
            <SegmentedControl
              label={p.entryType}
              value={draft.entryType}
              onChange={(entryType) => change({ entryType }, 'entryPrice')}
              options={ENTRY_TYPES.map((value) => ({
                value,
                label: p[`entry${value}`],
              }))}
            />
            {stopEntry && (
              <span className={fieldHintClass}>{p.stopEntryHint}</span>
            )}
          </fieldset>
          {priced ? (
            <Input
              label={stopEntry ? p.stopEntryPrice : p.entryPrice}
              inputMode="decimal"
              autoComplete="off"
              value={draft.entryPrice}
              onChange={(event) =>
                change({ entryPrice: event.target.value }, 'entryPrice')
              }
              error={errorOf(
                'entryPrice',
                stopEntry ? p.stopEntryPrice : p.entryPrice,
              )}
            />
          ) : (
            <div>
              <span className={fieldLabelClass}>{p.marketEntryPrice}</span>
              <p className="text-sm text-fg">
                {result ? (
                  <NumericText value={planPrice(result.entryPrice)} />
                ) : pair ? (
                  <LiveLastPrice market={draft.market} symbol={pair.symbol} />
                ) : (
                  copy.market.noValue
                )}
              </p>
              <span className={fieldHintClass}>{p.marketEntryNote}</span>
              {expectedFill && (
                <p className="mt-2 text-xs text-fg-2">
                  <span className="mr-1.5 text-xs text-muted-dim">
                    {p.expectedFill}
                  </span>
                  <NumericText value={planPrice(expectedFill)} />
                  <span className={fieldHintClass}>{p.expectedFillNote}</span>
                </p>
              )}
            </div>
          )}
        </Section>

        <Section title={p.sectionExits}>
          <Input
            label={p.stopLoss}
            inputMode="decimal"
            autoComplete="off"
            value={draft.stopLoss}
            onChange={(event) =>
              change({ stopLoss: event.target.value }, 'stopLoss')
            }
            error={errorOf('stopLoss', p.stopLoss)}
          />
          <Input
            label={p.takeProfit}
            inputMode="decimal"
            autoComplete="off"
            value={draft.takeProfit}
            onChange={(event) =>
              change({ takeProfit: event.target.value }, 'takeProfit')
            }
            error={errorOf('takeProfit', p.takeProfit)}
          />
        </Section>

        <Section title={p.sectionValidity}>
          {priced ? (
            <Input
              label={p.invalidationField}
              inputMode="decimal"
              autoComplete="off"
              value={draft.invalidationPrice}
              onChange={(event) =>
                change(
                  { invalidationPrice: event.target.value },
                  'invalidationPrice',
                )
              }
              error={errorOf('invalidationPrice', p.invalidationPrice)}
              hint={p.invalidationHint}
            />
          ) : (
            <div>
              <span className={fieldLabelClass}>{p.invalidationPrice}</span>
              <p className="text-sm text-muted">{p.invalidationMarket}</p>
            </div>
          )}
          <Input
            label={p.maxDeviationField}
            inputMode="decimal"
            autoComplete="off"
            value={draft.maxEntryDeviationR}
            onChange={(event) =>
              change(
                { maxEntryDeviationR: event.target.value },
                'maxEntryDeviationR',
              )
            }
            error={errorOf('maxEntryDeviationR', p.maxDeviation)}
            hint={p.maxDeviationHint}
          />
        </Section>

        <Section title={p.sectionSizing}>
          <AccountCapital
            capital={result?.capital ?? accountCapital}
            missing={
              Boolean(serverFields.capital) ||
              (accountCapital === null && !result)
            }
          />
          <Input
            label={`${p.riskPercent} (%)`}
            inputMode="decimal"
            autoComplete="off"
            value={draft.riskPercent}
            onChange={(event) =>
              change({ riskPercent: event.target.value }, 'riskPercent')
            }
            error={errorOf('riskPercent', p.riskPercent)}
            hint={p.riskHint}
          />
          {futures && (
            <Input
              label={p.leverage}
              inputMode="numeric"
              autoComplete="off"
              value={draft.leverage}
              onChange={(event) =>
                change({ leverage: event.target.value }, 'leverage')
              }
              error={errorOf('leverage', p.leverage)}
              hint={p.leverageHint}
            />
          )}
          {futures && (
            <div>
              <span className={fieldLabelClass}>{p.marginMode}</span>
              <p className="text-sm font-medium text-fg">{p.isolated}</p>
              <span className={fieldHintClass}>{p.isolatedHint}</span>
            </div>
          )}
        </Section>

        <Section title={p.sectionExpiry}>
          <Input
            label={p.expiryField}
            type="datetime-local"
            value={draft.expiry}
            onChange={(event) =>
              change({ expiry: event.target.value }, 'expiresAt')
            }
            error={errorOf('expiresAt', p.expiryField)}
            hint={p.expiryHint}
          />
          <div className="sm:col-span-2">
            <label htmlFor={noteId} className={fieldLabelClass}>
              {p.note}
            </label>
            <textarea
              id={noteId}
              rows={3}
              maxLength={NOTE_MAX + 100}
              value={draft.note}
              onChange={(event) => change({ note: event.target.value }, 'note')}
              className={fieldControlClass}
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteId + '-help'}
            />
            <span
              id={noteId + '-help'}
              className={noteError ? fieldErrorClass : fieldHintClass}
            >
              {noteError ?? p.noteHint}
            </span>
          </div>
        </Section>
      </div>

      <div
        className={classNames(
          'flex flex-col gap-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start',
          charted && chart && 'xl:static xl:row-span-1 xl:row-start-2',
        )}
      >
        <Panel
          id="plan-risk-title"
          title={p.riskTitle}
          aside={
            calculation.updating && result ? (
              <span className="inline-flex items-center gap-1 text-xs text-muted-dim">
                <Loader2
                  size={10}
                  aria-hidden="true"
                  className="animate-spin"
                />
                {p.riskUpdating}
              </span>
            ) : null
          }
        >
          <div aria-live="polite" aria-busy={calculation.updating}>
            {result ? (
              <div className={calculation.updating ? 'opacity-60' : undefined}>
                <PlanSnapshotRows snapshot={result.snapshot} single />
              </div>
            ) : calculation.isFetching ? (
              <Skeleton className="h-28 w-full" />
            ) : (
              !calcFailed && <p className="text-xs text-muted">{p.riskIdle}</p>
            )}
            {panelProblem && (
              <p className="mt-3 text-xs text-negative">{panelProblem}</p>
            )}
            {!checked.ok && result && (
              <p className="mt-3 text-xs text-muted-dim">{p.riskStale}</p>
            )}
            {calcFailed && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-negative">
                {problemOf(calculation.error)?.code ===
                'MARKET_PRICE_UNAVAILABLE'
                  ? p.priceUnavailable
                  : errorText(copy, calculation.error)}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void calculation.refetch()}
                >
                  {p.retry}
                </Button>
              </div>
            )}
          </div>
          <p className="mt-3 border-t border-line pt-2 text-xs leading-relaxed text-muted-dim">
            {messageText(copy, 'MSG42')}
          </p>
        </Panel>
        <PlanWarningsPanel
          warnings={result?.warnings ?? plan?.warnings ?? []}
          blocked={blocked}
          feeShareOfRisk={
            (result?.snapshot ?? plan?.snapshot)?.feeShareOfRisk ?? null
          }
        />
        {saveProblem &&
          !featureRefused &&
          deviation?.kind !== 'confirm' &&
          Object.keys(saveProblem.fieldErrors).length === 0 && (
            <Banner
              tone="danger"
              title={
                deviation?.kind === 'refused'
                  ? entryDeviationRefusedText(copy, deviation)
                  : errorText(
                      copy,
                      save.state.status === 'error' ? save.state.error : null,
                    )
              }
            >
              {saveProblem.code === 'PLAN_LIMIT_REACHED' && (
                <Link to="/subscription" className="font-medium">
                  {p.upgrade}
                </Link>
              )}
              {saveProblem.code === 'TRADING_BLOCKING_WARNING' && p.blockedHint}
            </Banner>
          )}
        <EntryDeviationDialog
          deviation={
            deviationOpen && deviation?.kind === 'confirm' ? deviation : null
          }
          pending={save.pending}
          onConfirm={() => void submit(true, true)}
          onClose={() => setDeviationOpen(false)}
        />
        <div className="flex flex-col gap-2">
          <Button type="submit" disabled={save.pending || !pairId}>
            <Save size={14} aria-hidden="true" />
            {p.saveDraft}
          </Button>
          <Button
            variant="secondary"
            disabled={save.pending || blocked || !pairId}
            aria-describedby={blocked ? 'plan-activate-blocked' : undefined}
            onClick={() => void submit(true)}
          >
            <Play size={14} aria-hidden="true" />
            {p.saveActivate}
          </Button>
          {futures && (
            <p className="text-xs text-muted">{p.futuresMarginNote}</p>
          )}
          {blocked && (
            <p id="plan-activate-blocked" className="text-xs text-negative">
              {messageText(copy, 'MSG18')}
            </p>
          )}
          <Link
            to={plan ? `/plans/${plan.id}` : '/plans'}
            className={buttonClassName('ghost', 'md', 'no-underline')}
          >
            {p.discard}
          </Link>
        </div>
      </div>
    </form>
  );
}

/**
 * The capital every plan is sized on (D-121): the profile's default
 * capital, changed on SCR-07 only. Missing, it says so in place of the
 * figure, as the server refuses every calculation and save without it.
 */
function AccountCapital({
  capital,
  missing,
}: {
  capital: Decimal | null | undefined;
  missing: boolean;
}) {
  const p = useCopy().plan;
  return (
    <div>
      <span className={fieldLabelClass}>{p.capital}</span>
      {missing || !capital ? (
        <p
          role={missing ? 'alert' : undefined}
          className={missing ? fieldErrorClass : 'text-sm text-muted'}
        >
          {missing ? p.capitalMissing : p.capitalUnknown}
        </p>
      ) : (
        <p className="text-sm text-fg">
          <NumericText value={planAmount(capital)} />
        </p>
      )}
      <Link to="/profile" className="mt-1 inline-block text-xs">
        {missing ? p.capitalSet : p.capitalChange}
      </Link>
    </div>
  );
}

/**
 * A MARKET entry's price before the plan is calculated: the pair's live last
 * price, so the field is not empty until the stop loss and take profit are in.
 */
function LiveLastPrice({
  market,
  symbol,
}: {
  market: MarketType;
  symbol: string;
}) {
  const copy = useCopy();
  const { ticker } = useLiveTicker(market, symbol);
  return ticker?.lastPrice ? (
    <NumericText value={planPrice(ticker.lastPrice)} />
  ) : (
    <>{copy.market.noValue}</>
  );
}
