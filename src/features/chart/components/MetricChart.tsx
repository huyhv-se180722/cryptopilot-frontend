import { useEffect, useRef } from 'react';
import {
  BaselineSeries,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
} from 'lightweight-charts';
import { useCopy, useLocale } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import type { Decimal, ISODateTime } from '../../../types/domain';
import { chartOptions, token, useThemeVersion } from './chart-theme';
import { chartOffsetSeconds, chartTime, zoneLabel } from './chart-time';

export interface MetricLine {
  id: string;
  /** Design token of the line colour. */
  colorToken: string;
  /** Left or right price scale, so two units can share the chart. */
  scale: 'left' | 'right';
  /**
   * Axis labels: compact (K / M / B) for amounts, 4 decimals for ratios,
   * 2 decimals for a worth in USDT.
   */
  format: 'amount' | 'ratio' | 'usdt';
  points: readonly { time: ISODateTime; value: Decimal }[];
  /**
   * A line (the default); bars from zero coloured by sign (positive and
   * negative tokens), as a daily PnL; or a line filled to zero, green above
   * and red below, with zero drawn as a firm line (`baseline`); or the same
   * all in the warning colour, for values at or below zero such as a
   * drawdown (`underwater`), so red keeps meaning a loss.
   */
  kind?: 'line' | 'histogram' | 'baseline' | 'underwater';
  /** The pane it is drawn in: 0 (the default) on top, 1 a smaller one below. */
  pane?: 0 | 1;
  /**
   * Design token of the numbers on the side of the line's pane. With it the
   * pane is also shaded, scale included, so a lower pane reads as a chart of
   * its own and not as the upper scale going on below zero a second time.
   */
  scaleColorToken?: string;
  /**
   * A name written in the top left of the line's pane; with the hovered
   * day's value after it while the pointer is on the chart.
   */
  title?: string;
  /** Points to point out, e.g. the highest and the lowest. */
  markers?: readonly {
    time: ISODateTime;
    position: 'above' | 'below' | 'value';
    colorToken: string;
    text: string;
  }[];
}

/**
 * A time series line chart in the theme of the analysis chart (SCR-11
 * open interest and long/short ratio). Drawing only: the values become
 * numbers for the chart library, the panels show the decimal strings.
 * Points are drawn where they exist; a gap is never filled. Times are in
 * the Trader's local time, as on the candle chart (chart-time.ts).
 */
export function MetricChart({
  label,
  lines,
  daily = false,
  note,
  lastValues = true,
  lowerPaneHeight = 90,
  className = 'h-[220px] w-full',
}: {
  label: string;
  lines: readonly MetricLine[];
  /** Points at the start of UTC days: drawn in UTC, as daily candles. */
  daily?: boolean;
  /**
   * The line under the chart in place of its time zone, for points that
   * are days counted in another zone (the equity curve's UTC+7 days).
   */
  note?: string;
  /**
   * The last value of each line on the scale. Off where the lines end on
   * the same value and their labels would cover each other and the scale.
   */
  lastValues?: boolean;
  /** Height in px of pane 1, when a line is drawn there. */
  lowerPaneHeight?: number;
  /** Size of the chart box. */
  className?: string;
}) {
  const copy = useCopy();
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const theme = useThemeVersion();
  const offset = chartOffsetSeconds(daily ? '1d' : 'intraday');

  useEffect(() => {
    if (!container.current) return;
    const data = (line: MetricLine) =>
      line.points.map((point) => ({
        time: chartTime(point.time, offset),
        value: Number(point.value),
      }));
    const left = lines.some((line) => line.scale === 'left');
    const options = chartOptions(locale);
    const chart = createChart(container.current, {
      ...options,
      // A number cut in half at the top or bottom edge is left out.
      rightPriceScale: { ...options.rightPriceScale, entireTextOnly: true },
      leftPriceScale: {
        visible: left,
        borderColor: options.rightPriceScale.borderColor,
        entireTextOnly: true,
      },
      // Daily points carry no time of day worth showing.
      ...(daily
        ? { timeScale: { ...options.timeScale, timeVisible: false } }
        : {}),
    });
    const titles: { line: MetricLine; element: HTMLDivElement }[] = [];
    const shades: { pane: number; element: HTMLDivElement }[] = [];
    for (const line of lines) {
      const common = {
        priceScaleId: line.scale,
        priceLineVisible: false,
        lastValueVisible: lastValues,
        priceFormat:
          line.format === 'amount'
            ? { type: 'volume' as const }
            : line.format === 'usdt'
              ? { type: 'price' as const, precision: 2, minMove: 0.01 }
              : { type: 'price' as const, precision: 4, minMove: 0.0001 },
      };
      const pane = line.pane ?? 0;
      const points = data(line);
      if (line.kind === 'histogram') {
        const up = token('--cp-positive');
        const down = token('--cp-negative');
        chart.addSeries(HistogramSeries, common, pane).setData(
          line.points.map((point, index) => ({
            ...points[index]!,
            color: point.value.startsWith('-') ? down : up,
          })),
        );
        continue;
      }
      const filled = line.kind === 'baseline' || line.kind === 'underwater';
      const above = line.kind === 'underwater' ? 'warning' : 'positive';
      const below = line.kind === 'underwater' ? 'warning' : 'negative';
      const series = filled
        ? chart.addSeries(
            BaselineSeries,
            {
              ...common,
              baseValue: { type: 'price', price: 0 },
              lineWidth: 2,
              topLineColor: token(`--cp-${above}`),
              topFillColor1: token(`--cp-${above}-dim`),
              topFillColor2: token(`--cp-${above}-bg`),
              bottomLineColor: token(`--cp-${below}`),
              bottomFillColor1: token(`--cp-${below}-bg`),
              bottomFillColor2: token(`--cp-${below}-dim`),
            },
            pane,
          )
        : chart.addSeries(
            LineSeries,
            { ...common, color: token(line.colorToken), lineWidth: 2 },
            pane,
          );
      series.setData(points);
      if (line.title)
        // Room above zero for the pane's title, and under the deepest value
        // for its figure.
        series
          .priceScale()
          .applyOptions({ scaleMargins: { top: 0.3, bottom: 0.25 } });
      if (line.scaleColorToken) {
        series
          .priceScale()
          .applyOptions({ textColor: token(line.scaleColorToken) });
        // Behind the canvas, which is transparent: the pane's shade.
        const element = document.createElement('div');
        element.className = 'pointer-events-none absolute inset-x-0 bg-raised';
        container.current.prepend(element);
        shades.push({ pane, element });
      }
      if (line.title) {
        const element = document.createElement('div');
        element.className =
          'pointer-events-none absolute left-2 z-[3] text-xs text-muted';
        element.dataset.pane = String(pane);
        element.textContent = line.title;
        container.current.appendChild(element);
        titles.push({ line, element });
      }
      if (filled)
        series.createPriceLine({
          price: 0,
          color: token('--cp-muted'),
          lineWidth: 1,
          lineStyle: 0,
          axisLabelVisible: false,
        });
      if (line.markers?.length)
        createSeriesMarkers(
          series,
          [...line.markers]
            .sort((a, b) => a.time.localeCompare(b.time))
            .map((marker) => ({
              time: chartTime(marker.time, offset),
              color: token(marker.colorToken),
              text: marker.text,
              ...(marker.position === 'value'
                ? {
                    // On the point itself: a lower pane is too short to
                    // hold an arrow under its deepest value.
                    position: 'atPriceMiddle' as const,
                    price: Number(
                      line.points.find((point) => point.time === marker.time)
                        ?.value ?? 0,
                    ),
                    shape: 'circle' as const,
                    size: 0.5,
                  }
                : marker.position === 'above'
                  ? {
                      position: 'aboveBar' as const,
                      shape: 'arrowDown' as const,
                    }
                  : {
                      position: 'belowBar' as const,
                      shape: 'arrowUp' as const,
                    }),
            })),
        );
    }
    if (lines.some((line) => line.pane === 1))
      chart.panes()[1]?.setHeight(lowerPaneHeight);
    chart.timeScale().fitContent();

    // Titles and shades follow their pane: placed once the panes are laid out.
    const place = () => {
      const panes = chart.panes();
      for (const { line, element } of titles) {
        const top = panes[line.pane ?? 0]?.getHTMLElement()?.offsetTop ?? 0;
        element.style.top = `${top + 4}px`;
      }
      for (const { pane, element } of shades) {
        const row = panes[pane]?.getHTMLElement();
        element.style.top = `${row?.offsetTop ?? 0}px`;
        element.style.height = `${row?.offsetHeight ?? 0}px`;
      }
    };
    const frame =
      titles.length || shades.length ? requestAnimationFrame(place) : 0;
    // As the axis writes it: a dot for decimals, a sign when not zero.
    const format = (value: number) => (value > 0 ? '+' : '') + value.toFixed(2);
    if (titles.length)
      chart.subscribeCrosshairMove((event) => {
        for (const { line, element } of titles) {
          const point =
            event.time === undefined
              ? undefined
              : data(line).find((item) => item.time === event.time);
          element.textContent = point
            ? `${line.title}: ${format(point.value)}${line.format === 'usdt' ? ' USDT' : ''}`
            : line.title!;
        }
      });
    return () => {
      cancelAnimationFrame(frame);
      for (const { element } of [...titles, ...shades]) element.remove();
      chart.remove();
    };
  }, [lines, theme, offset, locale, daily, lastValues, lowerPaneHeight]);

  return (
    <>
      <div
        ref={container}
        role="img"
        aria-label={label}
        className={`relative ${className}`}
      />
      <p className="mt-1 text-right text-xs text-muted-dim">
        {note ?? formatCopy(copy.chart.timeZone, { zone: zoneLabel(offset) })}
      </p>
    </>
  );
}
