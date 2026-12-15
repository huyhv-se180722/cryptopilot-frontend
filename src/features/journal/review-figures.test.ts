import { describe, expect, it } from 'vitest';
import { en } from '../../i18n/locales/en';
import { figureName } from './review-figures';

const names = en.performance.reviewFigures;

describe('D-173 figure names of the AI review', () => {
  it.each([
    ['EXPECTANCY_R', 'Expectancy per trade (R)'],
    ['LEAK_LOSS_BEYOND_STOP_AMOUNT', 'Losses beyond the stop'],
    ['AS_PLANNED_WIN_RATE_PCT', 'As planned · win rate'],
    ['BREACH_STOP_WIDENED_NET_PNL', 'Stop loss widened · net P/L'],
    ['BREACH_STOP_WIDENED_EXPECTANCY_R', 'Stop loss widened · expectancy (R)'],
    ['LESSON_AFTER_LOSS_R', 'Lesson: trading right after a loss · cost (R)'],
    ['AFTER_LOSS_TRADES', 'Right after a loss · trades'],
    ['AFTER_LOSS_RISK_RATIO', 'Risk after a loss vs usual'],
    ['NOT_AFTER_LOSS_EXPECTANCY_R', 'Other trades · expectancy (R)'],
    ['PREVIOUS_EXPECTANCY_R', 'Previous period · expectancy (R)'],
    ['EDGE_SETUP_SCORE_60_79_NET_PNL', 'Setup score 60–79 · net P/L'],
    ['EDGE_DIRECTION_LONG_TRADES', 'Direction Long · trades'],
    ['EDGE_TIMEFRAME_1H_WIN_RATE_PCT', 'Timeframe 1h · win rate'],
    ['EDGE_HOUR_08_12_EXPECTANCY_R', 'Entry hour 08–12h · expectancy (R)'],
  ])('%s reads "%s"', (code, name) => {
    expect(figureName(code, names)).toBe(name);
  });

  it('falls back to the words of a code it does not know', () => {
    expect(figureName('NEW_FIGURE_X', names)).toBe('new figure x');
  });
});
