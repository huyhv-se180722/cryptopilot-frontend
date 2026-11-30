import { describe, expect, it } from 'vitest';
import { wasEdited } from './post-format';

describe('the edited label (OBS-5)', () => {
  const created = '2026-11-30T10:00:00Z';

  it('is absent when the author never edited, whatever moderation changed', () => {
    expect(wasEdited(created, null)).toBe(false);
  });
  it('is absent for an edit within a minute of posting', () => {
    expect(wasEdited(created, '2026-11-30T10:00:30Z')).toBe(false);
  });
  it('shows for an edit a minute or more later', () => {
    expect(wasEdited(created, '2026-11-30T10:05:00Z')).toBe(true);
  });
});
