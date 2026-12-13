// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommentSection } from './components/CommentSection';
import type { CommunityService } from '../../services/api/contracts';
import { createPendingCommunityService } from '../../services/api/community';
import { ServiceError } from '../../services/api/errors';
import type { PostComment, PostReport } from '../../types/domain';
import { fakeAuth, page, renderRoutes, testTrader } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

const comment = (id: string, mine: boolean, name: string): PostComment => ({
  id,
  postId: 'p1',
  parentCommentId: null,
  author: { userId: 'u-' + id, displayName: name, avatarUrl: null },
  content: 'Text of ' + name,
  deleted: false,
  likeCount: 0,
  likedByMe: false,
  mine,
  createdAt: '2026-12-13T08:00:00Z',
  updatedAt: '2026-12-13T08:00:00Z',
  editedAt: null,
  replies: [],
});

function render(over: Partial<CommunityService>) {
  const community: CommunityService = {
    ...createPendingCommunityService(),
    comments: async () => ({
      items: [comment('c1', false, 'Lan Pham'), comment('c2', true, 'Me')],
      page: 1,
      pageSize: 20,
      total: 2,
    }),
    ...over,
  };
  return renderRoutes(
    [
      page(
        '/community/posts/p1',
        <CommentSection postId="p1" canWrite onGuest={() => undefined} />,
      ),
    ],
    '/community/posts/p1',
    fakeAuth({ restoreSession: async () => testTrader }),
    { community },
  );
}

describe('reporting a comment (D-125, TC_RPT_010)', () => {
  it("offers Report on another member's comment only", async () => {
    await render({});
    expect(
      await screen.findByRole('button', {
        name: 'Report the comment of Lan Pham',
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Report the comment of Me' }),
    ).toBeNull();
  });

  it('sends the reason and thanks the reporter (MSG34)', async () => {
    const user = userEvent.setup();
    const sent: [string, PostReport][] = [];
    await render({
      reportComment: async (id, report) => {
        sent.push([id, report]);
      },
    });
    await user.click(
      await screen.findByRole('button', {
        name: 'Report the comment of Lan Pham',
      }),
    );
    expect(await screen.findByText('Report comment')).toBeTruthy();
    await user.click(screen.getByLabelText('Abuse or harassment'));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(
      await screen.findByText('Thank you, your report has been submitted.'),
    ).toBeTruthy();
    expect(sent).toEqual([['c1', { reason: 'ABUSE', description: null }]]);
  });

  it('says so when the comment was already reported', async () => {
    const user = userEvent.setup();
    await render({
      reportComment: async () => {
        throw new ServiceError('refused', 'HTTP_ERROR', 409, {
          status: 409,
          code: 'COMMENT_ALREADY_REPORTED',
          messageCode: 'MSG34',
          messageArgs: [],
          fieldErrors: {},
        });
      },
    });
    await user.click(
      await screen.findByRole('button', {
        name: 'Report the comment of Lan Pham',
      }),
    );
    await user.click(await screen.findByLabelText('Spam'));
    await user.click(screen.getByRole('button', { name: 'Submit report' }));
    expect(
      await screen.findByText('You have already reported this comment.'),
    ).toBeTruthy();
  });
});
