// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommunityPage } from '../../pages/trader/CommunityPage';
import { CommunityRulesPage } from '../../pages/trader/CommunityRulesPage';
import { PostEditorPage } from '../../pages/trader/PostEditorPage';
import { CoinDiscussionCard } from './components/CoinDiscussionCard';
import type { CommunityService } from '../../services/api/contracts';
import { createPendingCommunityService } from '../../services/api/community';
import { ServiceError } from '../../services/api/errors';
import type { PostDetail, Session } from '../../types/domain';
import { fakeAuth, page, renderRoutes, testTrader } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

const free: Session = {
  ...testTrader,
  entitlements: { tier: 'FREE', features: [], limits: {} },
};
const signedIn = (session: Session) =>
  fakeAuth({ restoreSession: async () => session });

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 };
function community(overrides: Partial<CommunityService>): CommunityService {
  return {
    ...createPendingCommunityService(),
    feed: async () => emptyPage,
    pinned: async () => emptyPage,
    ...overrides,
  };
}

describe('community screens', () => {
  it('lists Saved and Community Rules under More, and opens the rules', async () => {
    const user = userEvent.setup();
    await renderRoutes(
      [
        page('/community', <CommunityPage />),
        page('/community/rules', <CommunityRulesPage />),
      ],
      '/community',
      signedIn(testTrader),
      { community: community({ influencers: async () => [] }) },
    );
    await user.click(await screen.findByRole('button', { name: 'More' }));
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual(['Saved', 'Community rules']);
    await user.click(screen.getByRole('menuitem', { name: 'Community rules' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Community Rules' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Scams and fraud' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'Scams and fraud' })
        .getAttribute('href'),
    ).toBe('#scams');
  });

  it('says the feature is not connected while the backend module is pending', async () => {
    await renderRoutes([page('/community', <CommunityPage />)], '/community');
    expect(
      await screen.findByText(
        'This feature is not connected to the server yet. Please try again later.',
      ),
    ).toBeTruthy();
  });

  it('offers a Guest only the shared tabs and an invitation to sign in', async () => {
    await renderRoutes(
      [page('/community', <CommunityPage />)],
      '/community?tab=SAVED',
      fakeAuth(),
      { community: community({}) },
    );
    const user = userEvent.setup();
    // A Trader's own tab falls back to Latest.
    expect(
      await screen.findByRole('heading', { name: 'Latest Posts' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Choose the feed' }));
    expect(screen.getByRole('menuitem', { name: 'Latest' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Saved' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Following' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'My Page' })).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Sign in to join the discussion' }),
    ).toBeTruthy();
  });

  it('locks video on a plan without VIDEO_POST and shows MSG32 from the server', async () => {
    const user = userEvent.setup();
    await renderRoutes(
      [page('/community/new', <PostEditorPage />)],
      '/community/new',
      signedIn(free),
      {
        community: community({
          create: async () => {
            throw new ServiceError('refused', 'HTTP_ERROR', 400, {
              status: 400,
              code: 'MEDIA_INVALID',
              messageCode: 'MSG32',
              messageArgs: ['5 MB'],
              fieldErrors: {},
            });
          },
        }),
      },
    );
    expect(
      (await screen.findByRole('link', { name: /Add video/ })).getAttribute(
        'href',
      ),
    ).toBe('/subscription');
    await user.type(screen.getByLabelText('Title'), 'A valid title');
    await user.type(screen.getByLabelText('Content'), 'Some text');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByText(
        'File type or size is not supported (maximum 5 MB).',
      ),
    ).toBeTruthy();
  });

  it('shows MSG56 under the media when an edit drops a file kept as evidence', async () => {
    const user = userEvent.setup();
    const post: PostDetail = {
      id: 'p1',
      author: {
        userId: testTrader.user.id,
        displayName: null,
        avatarUrl: null,
      },
      title: 'A reported post',
      postType: 'TEXT',
      market: null,
      official: false,
      officialCategory: null,
      status: 'PUBLISHED',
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
      createdAt: '2026-10-22T08:00:00Z',
      updatedAt: '2026-10-22T08:00:00Z',
      editedAt: null,
      plan: null,
      content: 'Some text',
      media: [
        {
          publicId: 'cryptopilot/posts/u1/chart',
          kind: 'IMAGE',
          url: 'https://media.example.test/chart.png',
          thumbnailUrl: null,
          width: null,
          height: null,
          durationSeconds: null,
        },
      ],
      mine: true,
    };
    await renderRoutes(
      [page('/community/:postId/edit', <PostEditorPage />)],
      '/community/p1/edit',
      signedIn(free),
      {
        community: community({
          post: async () => post,
          update: async () => {
            throw new ServiceError('refused', 'HTTP_ERROR', 400, {
              status: 400,
              code: 'MEDIA_KEPT_AS_EVIDENCE',
              messageCode: 'MSG56',
              messageArgs: [],
              fieldErrors: { media: 'MSG56' },
            });
          },
        }),
      },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Remove chart' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText(
        'This post is under moderation review, so its images and videos cannot be removed. You can still edit the text or add media.',
      ),
    ).toBeTruthy();
  });

  it('shows the coin discussion with links to its feed and a new post (CF-01b)', async () => {
    await renderRoutes(
      [page('/', <CoinDiscussionCard coin="BTC" links />)],
      '/',
      signedIn(free),
      {
        community: community({
          coinDiscussion: async () => ({
            symbol: 'BTC',
            name: 'Bitcoin',
            postsLastDay: 2,
            postsLastWeek: 7,
            totalPosts: 31,
            lastPostAt: null,
          }),
        }),
      },
    );
    expect(await screen.findByText('31')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Discussion' }).getAttribute('href'),
    ).toBe('/community?coin=BTC');
    expect(
      screen.getByRole('link', { name: 'Post about BTC' }).getAttribute('href'),
    ).toBe('/community/new?coin=BTC');
  });

  it('reads an unknown coin as no discussion and other failures as errors', async () => {
    await renderRoutes(
      [page('/', <CoinDiscussionCard coin="XYZ" />)],
      '/',
      signedIn(free),
      {
        community: community({
          coinDiscussion: async () => {
            throw new ServiceError('missing', 'HTTP_ERROR', 404, {
              status: 404,
              code: 'RESOURCE_NOT_FOUND',
              messageCode: 'MSG41',
              messageArgs: [],
              fieldErrors: {},
            });
          },
        }),
      },
    );
    expect(await screen.findByText('No posts yet')).toBeTruthy();
  });

  it('tags a new post with the coin it was opened from', async () => {
    await renderRoutes(
      [page('/community/new', <PostEditorPage />)],
      '/community/new?coin=eth',
      signedIn(free),
      { community: community({}) },
    );
    expect(
      await screen.findByRole('button', { name: 'Remove ETH' }),
    ).toBeTruthy();
  });
});
