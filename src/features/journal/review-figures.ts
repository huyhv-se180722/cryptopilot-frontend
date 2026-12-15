import type { Copy } from '../../i18n/locales/en';

type FigureNames = Copy['performance']['reviewFigures'];

/** Suffixes of a group's figure, longest first so `_EXPECTANCY_R` wins over `_R`. */
const METRICS = [
  'WIN_RATE_PCT',
  'EXPECTANCY_R',
  'NET_PNL',
  'TRADES',
  'AMOUNT',
  'R',
] as const;

const EDGE_DIMENSIONS = [
  'SETUP_SCORE',
  'DIRECTION',
  'TIMEFRAME',
  'HOUR',
] as const;

const words = (code: string) => code.toLowerCase().replaceAll('_', ' ');

/** An edge group's key as the page shows it: `60_79` → "60–79", `1H` → "1h", `08_12` → "08–12h". */
function edgeKey(
  dimension: (typeof EDGE_DIMENSIONS)[number],
  key: string,
  names: FigureNames,
): string {
  if (dimension === 'DIRECTION') {
    return key === 'LONG' || key === 'SHORT' ? names.edges[key] : words(key);
  }
  if (dimension === 'TIMEFRAME') return key.toLowerCase();
  const range = key.replace('_', '–');
  return dimension === 'HOUR' ? range + 'h' : range;
}

function groupName(prefix: string, names: FigureNames): string | undefined {
  const known = (names.groups as Record<string, string>)[prefix];
  if (known) return known;
  if (!prefix.startsWith('EDGE_')) return undefined;
  const rest = prefix.slice('EDGE_'.length);
  const dimension = EDGE_DIMENSIONS.find((d) => rest.startsWith(d + '_'));
  if (!dimension) return undefined;
  return `${names.edges[dimension]} ${edgeKey(dimension, rest.slice(dimension.length + 1), names)}`;
}

/**
 * The readable name of a figure the AI review cites (D-173 (5)), in the page
 * language: `BREACH_STOP_WIDENED_NET_PNL` → "Stop loss widened · net P/L". A
 * code this page does not know yet falls back to its words, never to nothing.
 */
export function figureName(code: string, names: FigureNames): string {
  const single = (names.single as Record<string, string>)[code];
  if (single) return single;
  for (const metric of METRICS) {
    if (!code.endsWith('_' + metric)) continue;
    const group = groupName(code.slice(0, -(metric.length + 1)), names);
    if (group) return `${group} · ${names.metrics[metric]}`;
  }
  return words(code);
}
