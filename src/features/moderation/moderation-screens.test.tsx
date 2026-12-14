// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminReportsPage } from '../../pages/admin/AdminReportsPage';
import type { ModerationService } from '../../services/api/contracts';
import { ServiceError } from '../../services/api/errors';
import { createPendingModerationService } from '../../services/api/moderation';
import type {
  CommentModerationCase,
  CommentQueueItem,
  ModeratedComment,
  ModerationCase,
  ModerationQueueItem,
  PostDetail,
  Session,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  // As a browser does: closing fires `close` on the dialog (R1-09).
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

const admin: Session = {
  user: {
    id: 'test-admin',
    email: 'admin@example.test',
    displayName: 'Test Admin',
    role: 'Admin',
    status: 'active',
  },
  entitlements: 'unknown',
};
const signedIn = fakeAuth({ restoreSession: async () => admin });

const base = {
  id: 'p1',
  author: { userId: 'u1', displayName: 'Official desk', avatarUrl: null },
  title: 'Platform update',
  postType: 'TEXT' as const,
  market: null,
  official: true,
  officialCategory: 'ANNOUNCEMENT' as const,
  status: 'PUBLISHED' as const,
  coins: [],
  likeCount: 0,
  commentCount: 0,
  viewCount: 0,
  bullishCount: 0,
  bearishCount: 0,
  myVote: null,
  sentiment: null,
  authorStanding: { influenceScore: 0, followers: 0, followedByMe: false },
  likedByMe: false,
  savedByMe: false,
  createdAt: '2026-10-21T08:00:00Z',
  updatedAt: '2026-10-21T08:00:00Z',
  editedAt: null,
  plan: null,
};
const item: ModerationQueueItem = {
  post: { ...base, excerpt: 'Maintenance tonight.', cover: null },
  reportCount: 1,
  reasons: ['SPAM'],
  firstReportedAt: '2026-10-21T09:00:00Z',
  lastReportedAt: '2026-10-21T09:00:00Z',
};
const detail: PostDetail = {
  ...base,
  content: 'Maintenance tonight.',
  media: [],
  mine: false,
};
const opened: ModerationCase = {
  post: detail,
  reports: [
    {
      id: 'r1',
      reporter: { userId: 'u2', displayName: 'Reporter', avatarUrl: null },
      reason: 'SPAM',
      description: null,
      status: 'REVIEWING',
      createdAt: '2026-10-21T09:00:00Z',
    },
  ],
};
const refusal = (status: number, code: string, messageCode: string) =>
  new ServiceError('refused', 'HTTP_ERROR', status, {
    status,
    code,
    messageCode,
    messageArgs: [],
    fieldErrors: {},
  });

function service(over: Partial<ModerationService>): ModerationService {
  return {
    ...createPendingModerationService(),
    queue: async () => ({ items: [item], page: 1, pageSize: 20, total: 1 }),
    open: async () => opened,
    ...over,
  };
}

describe('report moderation screen', () => {
  it('says the feature is not connected while the backend API is pending', async () => {
    await renderRoutes(
      [page('/admin/reports', <AdminReportsPage />)],
      '/admin/reports',
      signedIn,
    );
    expect(
      await screen.findByText(
        'This feature is not connected to the server yet. Please try again later.',
      ),
    ).toBeTruthy();
  });

  it("says an administrator's author cannot be banned (BR-58)", async () => {
    const user = userEvent.setup();
    await renderRoutes(
      [page('/admin/reports', <AdminReportsPage />)],
      '/admin/reports',
      signedIn,
      {
        moderation: service({
          decide: async () => {
            throw refusal(409, 'MODERATION_BAN_ADMIN_REFUSED', 'MSG62');
          },
        }),
      },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Review "Platform update"' }),
    );
    await user.click(await screen.findByRole('button', { name: /Ban author/ }));
    await user.click(screen.getByRole('button', { name: 'Ban author' }));
    expect(
      await screen.findByText(
        'An administrator cannot be banned from here (BR-58).',
      ),
    ).toBeTruthy();
    // R1-09 (TC_MOD_009): the confirmation closed, the case stays open.
    expect(
      screen.getByRole('button', { name: /Ban author/ }).closest('dialog')
        ?.open,
    ).toBe(true);
  });

  it('closes the review when the reports were decided meanwhile', async () => {
    const user = userEvent.setup();
    await renderRoutes(
      [page('/admin/reports', <AdminReportsPage />)],
      '/admin/reports',
      signedIn,
      {
        moderation: service({
          decide: async () => {
            throw refusal(404, 'RESOURCE_NOT_FOUND', 'MSG41');
          },
        }),
      },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Review "Platform update"' }),
    );
    await user.click(await screen.findByRole('button', { name: /Keep post/ }));
    expect(
      await screen.findByText(
        'These reports were already decided. The queue has been refreshed.',
      ),
    ).toBeTruthy();
  });
});

describe('hidden posts tab (DEF-04)', () => {
  const hiddenSummary = {
    ...item.post,
    id: 'p2',
    title: 'Pump group invite',
    status: 'HIDDEN' as const,
    updatedAt: '2026-11-30T10:00:00Z',
  };
  const hiddenDetail: PostDetail = {
    ...detail,
    id: 'p2',
    title: 'Pump group invite',
    status: 'HIDDEN',
  };

  /** A backend with one hidden post that a restore publishes again. */
  function withHidden(over: Partial<ModerationService> = {}) {
    let hidden = [hiddenSummary];
    const restored: string[] = [];
    const moderation = service({
      hidden: async () => ({
        items: hidden,
        page: 1,
        pageSize: 20,
        total: hidden.length,
      }),
      post: async () => hiddenDetail,
      restore: async (id) => {
        restored.push(id);
        hidden = hidden.filter((p) => p.id !== id);
        return { ...hiddenDetail, status: 'PUBLISHED' };
      },
      ...over,
    });
    return { moderation, restored };
  }

  async function openTab(moderation: ModerationService) {
    const user = userEvent.setup();
    await renderRoutes(
      [page('/admin/reports', <AdminReportsPage />)],
      '/admin/reports',
      signedIn,
      { moderation },
    );
    await user.click(await screen.findByRole('tab', { name: /Hidden posts/ }));
    return user;
  }

  it('says so when no post is hidden', async () => {
    await openTab(
      service({
        hidden: async () => ({ items: [], page: 1, pageSize: 20, total: 0 }),
      }),
    );
    expect(await screen.findByText('No hidden posts')).toBeTruthy();
  });

  it('lists a hidden post with its author', async () => {
    await openTab(withHidden().moderation);
    expect(await screen.findByText('Pump group invite')).toBeTruthy();
    expect(screen.getByText('Official desk')).toBeTruthy();
  });

  it('restores a hidden post, which leaves the list', async () => {
    const { moderation, restored } = withHidden();
    const user = await openTab(moderation);
    await user.click(
      await screen.findByRole('button', {
        name: 'View hidden post "Pump group invite"',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Restore post' }),
    );
    expect(await screen.findByText('Post published again.')).toBeTruthy();
    expect(restored).toEqual(['p2']);
    expect(await screen.findByText('No hidden posts')).toBeTruthy();
  });

  it('closes with a notice when the post is gone (404)', async () => {
    const { moderation } = withHidden({
      restore: async () => {
        throw refusal(404, 'RESOURCE_NOT_FOUND', 'MSG41');
      },
    });
    const user = await openTab(moderation);
    await user.click(
      await screen.findByRole('button', {
        name: 'View hidden post "Pump group invite"',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Restore post' }),
    );
    expect(
      await screen.findByText(
        'This post is no longer hidden. The list has been refreshed.',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Restore post' })).toBeNull(),
    );
  });
});

describe('reported comments tab (D-125, TC_MOD_016)', () => {
  const comment: ModeratedComment = {
    id: 'c1',
    postId: 'p9',
    postTitle: 'BTC weekly view',
    author: { userId: 'u3', displayName: 'Rude member', avatarUrl: null },
    content: 'You are all idiots.',
    status: 'PUBLISHED',
    createdAt: '2026-12-13T08:00:00Z',
    updatedAt: '2026-12-13T08:00:00Z',
  };
  const row: CommentQueueItem = {
    comment,
    reportCount: 1,
    reasons: ['ABUSE'],
    firstReportedAt: '2026-12-13T09:00:00Z',
    lastReportedAt: '2026-12-13T09:00:00Z',
  };
  const caseOf = (c: ModeratedComment): CommentModerationCase => ({
    comment: c,
    reports: [
      {
        id: 'cr1',
        reporter: { userId: 'u2', displayName: 'Reporter', avatarUrl: null },
        reason: 'ABUSE',
        description: 'Insults',
        reportedContent: 'You are all idiots.',
        status: 'REVIEWING',
        createdAt: '2026-12-13T09:00:00Z',
      },
    ],
  });

  /** A backend whose queue empties once the comment is decided. */
  function withComment(over: Partial<ModerationService> = {}) {
    let rows = [row];
    const decided: string[] = [];
    const moderation = service({
      commentQueue: async () => ({
        items: rows,
        page: 1,
        pageSize: 20,
        total: rows.length,
      }),
      openComment: async () => caseOf(comment),
      decideComment: async (id, action) => {
        decided.push(id + ':' + action);
        rows = [];
        return {
          commentId: id,
          action,
          commentStatus: 'HIDDEN',
          resolvedReports: 1,
          authorBanned: false,
        };
      },
      ...over,
    });
    return { moderation, decided };
  }

  async function openTab(moderation: ModerationService) {
    const user = userEvent.setup();
    await renderRoutes(
      [page('/admin/reports', <AdminReportsPage />)],
      '/admin/reports',
      signedIn,
      { moderation },
    );
    await user.click(
      await screen.findByRole('tab', { name: /Reported comments/ }),
    );
    return user;
  }

  it('says so when no comment is reported', async () => {
    await openTab(
      service({
        commentQueue: async () => ({
          items: [],
          page: 1,
          pageSize: 20,
          total: 0,
        }),
      }),
    );
    expect(await screen.findByText('No reported comments')).toBeTruthy();
  });

  it('hides a reported comment, which leaves the queue', async () => {
    const { moderation, decided } = withComment();
    const user = await openTab(moderation);
    expect(await screen.findByText('You are all idiots.')).toBeTruthy();
    expect(screen.getByText('BTC weekly view')).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Review the comment of Rude member' }),
    );
    expect(await screen.findByText('Insults')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Hide comment/ }));
    expect(await screen.findByText('Comment hidden.')).toBeTruthy();
    expect(decided).toEqual(['c1:HIDE_COMMENT']);
    expect(await screen.findByText('No reported comments')).toBeTruthy();
  });

  it('keeps a comment it hid restorable, as the decision promises', async () => {
    const restored: string[] = [];
    const { moderation } = withComment({
      restoreComment: async (id) => {
        restored.push(id);
        return { ...comment, status: 'PUBLISHED' };
      },
    });
    const user = await openTab(moderation);
    await user.click(
      await screen.findByRole('button', {
        name: 'Review the comment of Rude member',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: /Hide comment/ }),
    );
    // The case is decided and gone from the queue: the dialog stays on it.
    expect(await screen.findByText('The comment is hidden.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Restore comment' }));
    expect(await screen.findByText('Comment shown again.')).toBeTruthy();
    expect(restored).toEqual(['c1']);
    await waitFor(() =>
      expect(screen.queryByText('The comment is hidden.')).toBeNull(),
    );
  });

  it('asks before removing a comment', async () => {
    const { moderation, decided } = withComment();
    const user = await openTab(moderation);
    await user.click(
      await screen.findByRole('button', {
        name: 'Review the comment of Rude member',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: /Remove comment/ }),
    );
    expect(await screen.findByText('Remove this comment?')).toBeTruthy();
    expect(decided).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Remove comment' }));
    expect(await screen.findByText('Comment removed.')).toBeTruthy();
    expect(decided).toEqual(['c1:REMOVE_COMMENT']);
  });

  it('refuses to restore a hidden comment of a banned author', async () => {
    const { moderation } = withComment({
      openComment: async () => caseOf({ ...comment, status: 'HIDDEN' }),
      restoreComment: async () => {
        throw refusal(409, 'AUTHOR_BANNED', 'MSG43');
      },
    });
    const user = await openTab(moderation);
    await user.click(
      await screen.findByRole('button', {
        name: 'Review the comment of Rude member',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Restore comment' }),
    );
    expect(
      await screen.findByText(
        'The author is banned. Lift the ban before restoring this comment.',
      ),
    ).toBeTruthy();
  });
});
