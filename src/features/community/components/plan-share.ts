/**
 * Sharing a plan in a new post (D-165): the plan travels in the editor's
 * address (`/community/new?plan=<id>`), so a reload keeps it, and the chart
 * picture taken on the plan's screen in the router's history state, which
 * holds a File as it is.
 */
const KEY = 'planShareImage';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function planSharePath(planId: string) {
  return `/community/new?plan=${encodeURIComponent(planId)}`;
}

export function planShareState(image: File | null) {
  return image ? { [KEY]: image } : null;
}

/** The plan id of `?plan=`, or null when there is none or it is not an id. */
export function sharedPlanIdOf(params: URLSearchParams): string | null {
  const id = params.get('plan');
  return id && UUID.test(id) ? id : null;
}

/** The chart picture handed over in the history state, if any. */
export function planShareImageOf(state: unknown): File | null {
  if (typeof state !== 'object' || state === null) return null;
  const image = (state as Record<string, unknown>)[KEY];
  return image instanceof File ? image : null;
}

/** A canvas as a PNG file named after the plan's pair. */
export function canvasFile(
  canvas: HTMLCanvasElement,
  name: string,
): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) =>
        resolve(blob ? new File([blob], name, { type: 'image/png' }) : null),
      );
    } catch {
      // A canvas that cannot be read is shared without its picture.
      resolve(null);
    }
  });
}
