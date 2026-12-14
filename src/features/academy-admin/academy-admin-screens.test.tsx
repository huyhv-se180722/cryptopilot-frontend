// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link } from 'react-router-dom';
import { AdminAcademyEditorPage } from '../../pages/admin/AdminAcademyEditorPage';
import { AdminAcademyPage } from '../../pages/admin/AdminAcademyPage';
import {
  CoverUploadError,
  checkCover,
  createPendingAcademyAdminService,
} from '../../services/api/academy-admin';
import type { AcademyAdminService } from '../../services/api/contracts';
import { ServiceError } from '../../services/api/errors';
import type {
  AcademyArticleDraft,
  AdminAcademyArticle,
  AdminAcademyArticleSummary,
  AdminAcademyTopic,
  Session,
} from '../../types/domain';
import { fakeAuth, page, renderRoutes } from '../../test/render';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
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

const now = new Date().toISOString();
const basics: AdminAcademyTopic = {
  id: 't1',
  slug: 'basics',
  name: 'Basics',
  description: 'First steps',
  sortOrder: 0,
  articles: 2,
  version: 0,
};
const published: AdminAcademyArticleSummary = {
  id: 'a1',
  slug: 'what-is-crypto',
  title: 'What is crypto?',
  topicSlug: 'basics',
  topicName: 'Basics',
  level: 'BEGINNER',
  status: 'PUBLISHED',
  sortOrder: 0,
  pathOrder: 1,
  publishedAt: now,
  updatedAt: now,
};
const draft: AdminAcademyArticleSummary = {
  ...published,
  id: 'a2',
  slug: 'a-draft',
  title: 'A draft',
  status: 'DRAFT',
  pathOrder: null,
  publishedAt: null,
};
const lesson: AdminAcademyArticle = {
  id: 'a2',
  topic: 'basics',
  slug: 'a-draft',
  title: 'A draft',
  summary: 'Summary',
  body: 'Body',
  level: 'BEGINNER',
  readingMinutes: 5,
  sortOrder: 0,
  pathOrder: null,
  appLink: null,
  coverImageUrl: null,
  coverCredit: null,
  status: 'DRAFT',
  publishedAt: null,
  createdAt: now,
  updatedAt: now,
  version: 3,
};

function problem(status: number, code: string) {
  return new ServiceError('refused', 'HTTP_ERROR', status, {
    status,
    code,
    messageCode: 'MSG43',
    messageArgs: [],
    fieldErrors: {},
  });
}

function service(overrides: Partial<AcademyAdminService>): AcademyAdminService {
  return {
    ...createPendingAcademyAdminService(),
    articles: async () => ({
      items: [published, draft],
      page: 1,
      pageSize: 20,
      total: 2,
    }),
    topics: async () => [basics],
    article: async () => lesson,
    ...overrides,
  };
}

function openList(academyAdmin: AcademyAdminService) {
  return renderRoutes(
    [page('/admin/academy', <AdminAcademyPage />)],
    '/admin/academy',
    signedIn,
    { academyAdmin },
  );
}

function openEditor(academyAdmin: AcademyAdminService, path: string) {
  return renderRoutes(
    [
      page('/admin/academy', <p>list</p>),
      page('/admin/academy/new', <AdminAcademyEditorPage />),
      page('/admin/academy/:articleId', <AdminAcademyEditorPage />),
    ],
    path,
    signedIn,
    { academyAdmin },
  );
}

describe('Academy console (T-114)', () => {
  it('lists every status and publishes a draft, hides a published lesson', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    await openList(
      service({
        publish: async (id) => {
          calls.push('publish ' + id);
          return lesson;
        },
        hide: async (id) => {
          calls.push('hide ' + id);
          return lesson;
        },
      }),
    );
    expect(await screen.findByText('What is crypto?')).toBeTruthy();
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(1);
    await user.click(screen.getByRole('button', { name: 'Publish "A draft"' }));
    expect(await screen.findByText(/Lesson published/)).toBeTruthy();
    await user.click(
      screen.getByRole('button', { name: 'Hide "What is crypto?"' }),
    );
    expect(await screen.findByText(/Lesson hidden/)).toBeTruthy();
    expect(calls).toEqual(['publish a2', 'hide a1']);
  });

  it('asks before deleting and shows why a published lesson is refused', async () => {
    const user = userEvent.setup();
    await openList(
      service({
        remove: async () => {
          throw problem(409, 'ACADEMY_ARTICLE_PUBLISHED');
        },
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete "What is crypto?"' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText(/A published lesson cannot be deleted/),
    ).toBeTruthy();
  });

  it('shows why a topic that holds lessons is not deleted', async () => {
    const user = userEvent.setup();
    await openList(
      service({
        removeTopic: async () => {
          throw problem(409, 'ACADEMY_TOPIC_IN_USE');
        },
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete topic "Basics"' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/still holds lessons/)).toBeTruthy();
  });

  it('refuses a malformed slug before sending, then marks a taken one', async () => {
    const user = userEvent.setup();
    const sent: AcademyArticleDraft[] = [];
    await openEditor(
      service({
        create: async (d) => {
          sent.push(d);
          throw problem(409, 'ACADEMY_SLUG_TAKEN');
        },
      }),
      '/admin/academy/new',
    );
    await user.selectOptions(
      await screen.findByLabelText('Topic'),
      await screen.findByRole('option', { name: 'Basics' }),
    );
    await user.type(screen.getByLabelText('Title'), 'New lesson');
    await user.type(screen.getByLabelText('Slug'), 'Bad Slug');
    await user.type(screen.getByLabelText('Summary'), 'A summary');
    await user.type(screen.getByLabelText('Content'), 'Some content');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(
      await screen.findByText(/Use lower-case letters and digits/),
    ).toBeTruthy();
    expect(sent).toHaveLength(0);
    await user.clear(screen.getByLabelText('Slug'));
    await user.type(screen.getByLabelText('Slug'), 'what-is-crypto');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(
      await screen.findByText('This slug is already used by another lesson.'),
    ).toBeTruthy();
    expect(sent[0]).toMatchObject({
      topic: 'basics',
      slug: 'what-is-crypto',
      readingMinutes: 5,
      pathOrder: null,
    });
  });

  it('saves a new lesson as a draft and returns to the list', async () => {
    const user = userEvent.setup();
    await openEditor(
      service({ create: async () => lesson }),
      '/admin/academy/new',
    );
    await user.selectOptions(
      await screen.findByLabelText('Topic'),
      await screen.findByRole('option', { name: 'Basics' }),
    );
    await user.type(screen.getByLabelText('Title'), 'New lesson');
    await user.type(screen.getByLabelText('Slug'), 'new-lesson');
    await user.type(screen.getByLabelText('Summary'), 'A summary');
    await user.type(screen.getByLabelText('Content'), 'Some content');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('list')).toBeTruthy();
  });

  it('sends the version it was opened from and reports an edit conflict', async () => {
    const user = userEvent.setup();
    const versions: number[] = [];
    await openEditor(
      service({
        update: async (_id, _d, version) => {
          versions.push(version);
          throw problem(409, 'ACADEMY_EDIT_CONFLICT');
        },
      }),
      '/admin/academy/a2',
    );
    await user.type(await screen.findByLabelText('Title'), ' edited');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(/changed by someone else after you opened it/),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload lesson' })).toBeTruthy();
    expect(versions).toEqual([3]);
  });

  it('opens a lesson again on its version now, not a stale copy', async () => {
    const user = userEvent.setup();
    let version = 3;
    const sent: number[] = [];
    await renderRoutes(
      [
        page('/admin/academy', <Link to="/admin/academy/a2">edit again</Link>),
        page('/admin/academy/:articleId', <AdminAcademyEditorPage />),
      ],
      '/admin/academy/a2',
      signedIn,
      {
        academyAdmin: service({
          article: async () => ({ ...lesson, version }),
          update: async (_id, _d, base) => {
            sent.push(base);
            if (base !== version) throw problem(409, 'ACADEMY_EDIT_CONFLICT');
            version += 1;
            return { ...lesson, version };
          },
        }),
      },
    );
    await screen.findByLabelText('Title');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    // Published or hidden from the list meanwhile: a new version.
    version = 4;
    await user.click(await screen.findByRole('link', { name: 'edit again' }));
    await user.type(await screen.findByLabelText('Title'), ' edited');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByRole('link', { name: 'edit again' }),
    ).toBeTruthy();
    expect(sent).toEqual([4]);
  });

  it('uploads a cover, previews it and sends its address with the lesson', async () => {
    const user = userEvent.setup();
    const address =
      'https://res.cloudinary.com/demo/image/upload/v1/cryptopilot/academy/x.png';
    const sent: AcademyArticleDraft[] = [];
    await openEditor(
      service({
        uploadCover: async () => address,
        update: async (_id, d) => {
          sent.push(d);
          return lesson;
        },
      }),
      '/admin/academy/a2',
    );
    await user.upload(
      await screen.findByLabelText('Cover image'),
      new File(['png'], 'cover.png', { type: 'image/png' }),
    );
    expect(
      (await screen.findByAltText('Cover preview')).getAttribute('src'),
    ).toBe(address);
    expect(screen.getByRole('button', { name: 'Replace image' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('list')).toBeTruthy();
    expect(sent[0]?.coverImageUrl).toBe(address);
  });

  it('shows why a cover was not uploaded', async () => {
    const user = userEvent.setup({ applyAccept: false });
    await openEditor(
      service({
        uploadCover: async () => {
          throw new CoverUploadError('format');
        },
      }),
      '/admin/academy/a2',
    );
    await user.upload(
      await screen.findByLabelText('Cover image'),
      new File(['gif'], 'cover.gif', { type: 'image/gif' }),
    );
    expect(
      await screen.findByText('Choose a JPG, PNG or WEBP image.'),
    ).toBeTruthy();
    expect(screen.queryByAltText('Cover preview')).toBeNull();
  });
});

describe('cover check', () => {
  it('refuses another format, an empty file and one over 10 MB', () => {
    const reason = (name: string, size: number) => {
      try {
        checkCover({ name, size });
        return 'ok';
      } catch (e) {
        return (e as CoverUploadError).reason;
      }
    };
    expect(reason('a.PNG', 10)).toBe('ok');
    expect(reason('a.webp', 10)).toBe('ok');
    expect(reason('a.gif', 10)).toBe('format');
    expect(reason('a.png', 0)).toBe('size');
    expect(reason('a.jpg', 10 * 1024 * 1024 + 1)).toBe('size');
  });
});
