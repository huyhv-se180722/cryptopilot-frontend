import type { PostMediaRef, PostSentiment } from '../../../types/domain';

/**
 * What the Post dialog hands to the full editor at /community/new when the
 * author expands it: the text so far, the stance, the coin tags and the
 * images already uploaded (an upload still running cannot be handed over).
 * It travels in the router's history state, which survives a reload.
 */
export interface ComposerDraft {
  title: string;
  content: string;
  sentiment: PostSentiment | null;
  coins: readonly string[];
  /** Uploaded images; `preview` is an object URL the editor now owns. */
  media: readonly { ref: PostMediaRef; preview: string | null }[];
}

const KEY = 'composerDraft';

export function composerDraftState(draft: ComposerDraft) {
  return { [KEY]: draft };
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** The draft in a location's state, or null when there is none or it is not one. */
export function composerDraftOf(state: unknown): ComposerDraft | null {
  if (typeof state !== 'object' || state === null) return null;
  const draft = (state as Record<string, unknown>)[KEY];
  if (typeof draft !== 'object' || draft === null) return null;
  const d = draft as Record<string, unknown>;
  if (!isText(d.title) || !isText(d.content)) return null;
  const sentiment =
    d.sentiment === 'BULLISH' || d.sentiment === 'BEARISH' ? d.sentiment : null;
  const coins = Array.isArray(d.coins) ? d.coins.filter(isText) : [];
  const media: ComposerDraft['media'] = Array.isArray(d.media)
    ? d.media.flatMap((item: unknown) => {
        if (typeof item !== 'object' || item === null) return [];
        const m = item as Record<string, unknown>;
        const ref = m.ref as Record<string, unknown> | null | undefined;
        if (!ref || !isText(ref.publicId)) return [];
        const kind = ref.kind;
        if (kind !== 'IMAGE' && kind !== 'VIDEO') return [];
        return [
          {
            ref: { publicId: ref.publicId, kind },
            preview: isText(m.preview) ? m.preview : null,
          },
        ];
      })
    : [];
  return { title: d.title, content: d.content, sentiment, coins, media };
}
