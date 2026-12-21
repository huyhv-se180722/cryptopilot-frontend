// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { RouteObject } from 'react-router-dom';
import { GuestOnlyRoute } from './GuestOnlyRoute';
import { routes } from './router';

/** The chain of routes from the root to the one with `path`. */
function chainTo(list: RouteObject[], path: string): RouteObject[] | null {
  for (const route of list) {
    if (route.path === path) return [route];
    const below = chainTo(route.children ?? [], path);
    if (below) return [route, ...below];
  }
  return null;
}

describe('router', () => {
  it('guards the landing page like sign-in, so a kept session goes home (T-168)', () => {
    const chain = chainTo(routes, '/');
    expect(chain).not.toBeNull();
    expect(
      chain!.some(
        (route) =>
          (route.element as { type?: unknown } | undefined)?.type ===
          GuestOnlyRoute,
      ),
    ).toBe(true);
  });
});
