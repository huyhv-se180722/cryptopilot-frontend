import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Lock,
  Video,
  X,
} from 'lucide-react';
import { Alert as Banner } from '../../../components/feedback/States';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import {
  fieldControlClass,
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from '../../../components/ui/field-styles';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import type {
  PostSentiment,
  MarketType,
  OfficialCategory,
  PostDetail,
  PostDraft,
  PostMediaKind,
  PostMediaRef,
} from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import { useMediaUpload } from '../hooks/use-community';
import type { ComposerDraft } from './composer-draft';

const TITLE = { min: 5, max: 150 };
const CONTENT_MAX = 10_000;
const COINS_MAX = 5;
const IMAGES_MAX = 4;
const COIN = /^[A-Z0-9]{1,20}$/;
const CATEGORIES: readonly OfficialCategory[] = [
  'ANNOUNCEMENT',
  'PLATFORM_UPDATE',
  'EDUCATION',
];
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';
const VIDEO_TYPES = 'video/mp4,video/webm';

interface MediaItem {
  key: string;
  name: string;
  kind: PostMediaKind;
  preview: string | null;
  status: 'uploading' | 'ready' | 'error';
  progress: number;
  ref: PostMediaRef | null;
  error: string | null;
  /** Object URL to release when the item goes. */
  owned: boolean;
  controller: AbortController | null;
}

/** A file about to be uploaded, with its preview and the way to stop it. */
function pendingItem(file: File, kind: PostMediaKind): MediaItem {
  const preview = kind === 'IMAGE' ? URL.createObjectURL(file) : null;
  return {
    key: crypto.randomUUID(),
    name: file.name,
    kind,
    preview,
    status: 'uploading',
    progress: 0,
    ref: null,
    error: null,
    owned: preview !== null,
    controller: new AbortController(),
  };
}

type Field = 'category' | 'title' | 'content' | 'coins' | 'media';
type FieldErrors = Partial<Record<Field, string | undefined>>;

/**
 * SCR-26 Create / edit post (SRS 3.7.2, UC-27, UC-29): title 5–150,
 * content 1–10,000, up to 5 coin tags, an optional market, and up to 4
 * images or 1 video (BR-44) uploaded one by one before publishing. Video
 * needs `VIDEO_POST` (BR-43); the server's answer (MSG29, MSG32) wins.
 * An Admin's official post (UC-44) adds its category (BR-61) and has no
 * media until the backend signs uploads for an Admin (Q-81).
 */
export function PostForm({
  post,
  initialCoins = [],
  initialDraft,
  initialImages,
  initialMarket,
  official = false,
  videoAllowed,
  coinSuggestions,
  onSubmit,
  onCancel,
}: {
  /** The post being edited, or undefined for a new one. */
  post?: PostDetail;
  /** Coin tags of a new post opened from a coin's page (SCR-10, SCR-11). */
  initialCoins?: readonly string[];
  /** A new post's text, stance and uploaded images from the Post dialog. */
  initialDraft?: Omit<ComposerDraft, 'coins'>;
  /**
   * Images of a new post to upload as soon as the form opens, such as the
   * chart captured when a plan is shared (D-165).
   */
  initialImages?: readonly File[];
  /** A new post's market, such as a shared plan's (D-165). */
  initialMarket?: MarketType;
  /** An announcement of the administration console (UC-44). */
  official?: boolean;
  videoAllowed: boolean;
  coinSuggestions: readonly string[];
  /** Resolves with the refusal, if any. */
  onSubmit: (draft: PostDraft) => Promise<unknown>;
  onCancel: () => void;
}) {
  const copy = useCopy();
  const c = copy.community;
  const f = c.form;
  const upload = useMediaUpload();
  const listId = useId();
  const [category, setCategory] = useState<OfficialCategory>(
    post?.officialCategory ?? 'ANNOUNCEMENT',
  );
  const [title, setTitle] = useState(post?.title ?? initialDraft?.title ?? '');
  const [content, setContent] = useState(
    post?.content ?? initialDraft?.content ?? '',
  );
  const [market, setMarket] = useState<MarketType | ''>(
    post?.market ?? initialMarket ?? '',
  );
  const [sentiment, setSentiment] = useState<PostSentiment | ''>(
    post?.sentiment ?? initialDraft?.sentiment ?? '',
  );
  const [coins, setCoins] = useState<string[]>([
    ...(post?.coins ?? initialCoins),
  ]);
  const [coinText, setCoinText] = useState('');
  // Images handed over (a shared plan's chart, D-165) start as uploading.
  // Their previews are not released with the form: React's second mount in
  // development runs the release first and would leave a broken preview.
  // One preview per shared plan lives until the page is left.
  const [handedOver] = useState(() =>
    (initialImages ?? []).slice(0, IMAGES_MAX).map((file) => ({
      file,
      item: { ...pendingItem(file, 'IMAGE'), owned: false },
    })),
  );
  const [media, setMedia] = useState<MediaItem[]>(() => [
    ...(post?.media.map((m): MediaItem => ({
      key: m.publicId,
      name: m.publicId.split('/').pop() ?? m.publicId,
      kind: m.kind,
      preview: m.kind === 'VIDEO' ? m.thumbnailUrl : m.url,
      status: 'ready',
      progress: 1,
      ref: { publicId: m.publicId, kind: m.kind },
      error: null,
      owned: false,
      controller: null,
    })) ??
      initialDraft?.media.map((m): MediaItem => ({
        key: m.ref.publicId,
        name: m.ref.publicId.split('/').pop() ?? m.ref.publicId,
        kind: m.ref.kind,
        preview: m.preview,
        status: 'ready',
        progress: 1,
        ref: m.ref,
        error: null,
        owned: m.preview?.startsWith('blob:') ?? false,
        controller: null,
      })) ??
      []),
    ...handedOver.map(({ item }) => item),
  ]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  // T-166: a refusal of the whole post is shown above the form, while the
  // Trader is at its button below; it is brought into view and focused, so
  // it is seen and read out.
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notice) return;
    const banner = noticeRef.current;
    banner?.scrollIntoView?.({ block: 'center' });
    banner?.focus({ preventScroll: true });
  }, [notice]);
  const [pending, setPending] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const mediaRef = useRef(media);
  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  // Uploads in flight stop and previews are released with the form.
  useEffect(
    () => () => {
      for (const item of mediaRef.current) {
        item.controller?.abort();
        if (item.owned && item.preview) URL.revokeObjectURL(item.preview);
      }
    },
    [],
  );

  const hasVideo = media.some((m) => m.kind === 'VIDEO');
  const images = media.filter((m) => m.kind === 'IMAGE').length;
  const uploading = media.some((m) => m.status === 'uploading');
  const failed = media.some((m) => m.status === 'error');

  function patch(key: string, change: Partial<MediaItem>) {
    setMedia((items) =>
      items.map((item) => (item.key === key ? { ...item, ...change } : item)),
    );
  }

  function start(file: File, kind: PostMediaKind) {
    const item = pendingItem(file, kind);
    setMedia((items) => [...items, item]);
    if (item.controller) send(item.key, kind, file, item.controller);
  }

  function send(
    key: string,
    kind: PostMediaKind,
    file: File,
    controller: AbortController,
  ) {
    upload(
      file,
      kind,
      (share) => patch(key, { progress: share }),
      controller.signal,
    ).then(
      (ref) => patch(key, { status: 'ready', ref, controller: null }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        patch(key, {
          status: 'error',
          error: errorText(copy, error),
          controller: null,
        });
      },
    );
  }

  // Sent when the form opens and stopped when it goes; React's second mount
  // in development stops the first upload and sends it again.
  useEffect(() => {
    const controllers = handedOver.map(({ item, file }) => {
      const controller = new AbortController();
      send(item.key, item.kind, file, controller);
      return controller;
    });
    return () => controllers.forEach((controller) => controller.abort());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- T-155: `send` only writes state through callbacks; the images are fixed when the form opens.
  }, [handedOver]);

  function addFiles(files: FileList | null, kind: PostMediaKind) {
    if (!files || files.length === 0) return;
    setErrors((e) => ({ ...e, media: undefined }));
    if (kind === 'VIDEO') {
      if (media.length > 0) {
        setErrors((e) => ({ ...e, media: f.mixNotAllowed }));
        return;
      }
      const file = files[0];
      if (file) start(file, 'VIDEO');
      return;
    }
    if (hasVideo) {
      setErrors((e) => ({ ...e, media: f.mixNotAllowed }));
      return;
    }
    const room = IMAGES_MAX - images;
    const picked = [...files];
    if (picked.length > room)
      setErrors((e) => ({ ...e, media: f.tooManyImages }));
    for (const file of picked.slice(0, Math.max(0, room))) start(file, 'IMAGE');
  }

  function removeMedia(key: string) {
    setMedia((items) => {
      const item = items.find((m) => m.key === key);
      item?.controller?.abort();
      if (item?.owned && item.preview) URL.revokeObjectURL(item.preview);
      return items.filter((m) => m.key !== key);
    });
    setErrors((e) => ({ ...e, media: undefined }));
  }

  function addCoin(raw: string) {
    const symbol = raw.trim().replace(/^\$/, '').toUpperCase();
    setCoinText('');
    if (!symbol || coins.includes(symbol)) return;
    if (coins.length >= COINS_MAX) {
      setErrors((e) => ({ ...e, coins: f.coinsFull }));
      return;
    }
    if (!COIN.test(symbol)) {
      setErrors((e) => ({ ...e, coins: f.coinsInvalid }));
      return;
    }
    setErrors((e) => ({ ...e, coins: undefined }));
    setCoins((list) => [...list, symbol]);
  }

  function onCoinKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addCoin(coinText);
    } else if (event.key === 'Backspace' && coinText === '' && coins.length) {
      setCoins((list) => list.slice(0, -1));
    }
  }

  function validate(): FieldErrors {
    const found: FieldErrors = {};
    const t = title.trim().length;
    if (t < TITLE.min || t > TITLE.max) found.title = f.titleLength;
    const n = content.trim().length;
    if (n < 1 || n > CONTENT_MAX) found.content = f.contentLength;
    if (coins.length > COINS_MAX) found.coins = f.coinsFull;
    if (uploading || failed) found.media = f.waitUploads;
    return found;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    const pendingCoin = coinText.trim();
    const allCoins =
      pendingCoin && !coins.includes(pendingCoin.toUpperCase())
        ? [...coins, pendingCoin.replace(/^\$/, '').toUpperCase()]
        : coins;
    if (pendingCoin) {
      setCoins(allCoins);
      setCoinText('');
    }
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPending(true);
    const refusal = await onSubmit({
      title: title.trim(),
      content: content.trim(),
      market: market === '' ? null : market,
      coins: allCoins,
      media: media.flatMap((m) => (m.ref ? [m.ref] : [])),
      ...(official
        ? { officialCategory: category }
        : { sentiment: sentiment === '' ? null : sentiment }),
    });
    setPending(false);
    if (!refusal) return;
    const problem = problemOf(refusal);
    const fields = problem?.fieldErrors ?? {};
    const server: FieldErrors = {};
    if (fields.officialCategory) server.category = f.categoryInvalid;
    if (fields.title) server.title = f.titleLength;
    if (fields.content) server.content = f.contentLength;
    if (fields.coins) server.coins = f.coinsInvalid;
    if (
      problem?.code === 'MEDIA_INVALID' ||
      problem?.messageCode === 'MSG29' ||
      Object.keys(fields).some((k) => k.startsWith('media'))
    )
      server.media = errorText(copy, refusal);
    setErrors(server);
    if (Object.keys(server).length === 0) setNotice(errorText(copy, refusal));
  }

  const counter = (n: number, max: number) => (
    <span
      className={classNames(
        'font-mono',
        n > max ? 'text-negative' : 'text-muted-x',
      )}
    >
      {n}/{max}
    </span>
  );

  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="grid gap-5">
      {notice && (
        <div ref={noticeRef} tabIndex={-1} className="outline-none">
          <Banner tone="danger" title={notice} />
        </div>
      )}
      {official && (
        <div className="sm:max-w-xs">
          <Select
            label={f.category}
            value={category}
            onChange={(e) => setCategory(e.target.value as OfficialCategory)}
            error={errors.category}
          >
            {CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {c[`category${value}`]}
              </option>
            ))}
          </Select>
          {!errors.category && (
            <span className={fieldHintClass}>{f.categoryHint}</span>
          )}
        </div>
      )}
      <div>
        <Input
          label={f.title}
          value={title}
          maxLength={TITLE.max + 50}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={listId + '-title-note'}
        />
        <div
          id={listId + '-title-note'}
          className="mt-1 flex justify-between gap-2 text-xs"
        >
          {errors.title ? (
            <span className={classNames(fieldErrorClass, 'mt-0')}>
              {errors.title}
            </span>
          ) : (
            <span className={classNames(fieldHintClass, 'mt-0')}>
              {f.titleHint}
            </span>
          )}
          {counter(title.trim().length, TITLE.max)}
        </div>
      </div>

      <div>
        <label htmlFor={listId + '-content'} className={fieldLabelClass}>
          {f.content}
        </label>
        <textarea
          id={listId + '-content'}
          rows={8}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          aria-invalid={errors.content ? true : undefined}
          aria-describedby={listId + '-content-note'}
          className={classNames(fieldControlClass, 'min-h-40 resize-y')}
        />
        <div
          id={listId + '-content-note'}
          className="mt-1 flex justify-between gap-2 text-xs"
        >
          {errors.content ? (
            <span className={classNames(fieldErrorClass, 'mt-0')}>
              {errors.content}
            </span>
          ) : (
            <span className={classNames(fieldHintClass, 'mt-0')}>
              {f.contentHint}
            </span>
          )}
          {counter(content.trim().length, CONTENT_MAX)}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
        <div>
          <label htmlFor={listId + '-coin'} className={fieldLabelClass}>
            {f.coins}
          </label>
          <div
            className={classNames(
              fieldControlClass,
              'flex flex-wrap items-center gap-1.5 py-2',
              errors.coins && 'border-negative',
            )}
          >
            {coins.map((coin) => (
              <span
                key={coin}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-raised py-0.5 pr-1 pl-2 font-mono text-xs font-semibold text-primary"
              >
                ${coin}
                <button
                  type="button"
                  aria-label={formatCopy(f.removeCoin, { coin })}
                  title={formatCopy(f.removeCoin, { coin })}
                  onClick={() => setCoins((l) => l.filter((x) => x !== coin))}
                  className="rounded-full p-0.5 text-muted-dim hover:bg-raised-hover hover:text-fg-2"
                >
                  <X size={10} aria-hidden="true" />
                </button>
              </span>
            ))}
            <input
              id={listId + '-coin'}
              list={listId + '-coins'}
              value={coinText}
              disabled={coins.length >= COINS_MAX}
              placeholder={coins.length >= COINS_MAX ? '' : f.coinsPlaceholder}
              onChange={(e) => {
                const value = e.target.value;
                if (value.endsWith(',')) addCoin(value.slice(0, -1));
                else setCoinText(value);
              }}
              onKeyDown={onCoinKey}
              onBlur={() => coinText && addCoin(coinText)}
              aria-invalid={errors.coins ? true : undefined}
              aria-describedby={listId + '-coin-note'}
              className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-x placeholder:normal-case"
            />
            <datalist id={listId + '-coins'}>
              {coinSuggestions
                .filter((s) => !coins.includes(s))
                .map((s) => (
                  <option key={s} value={s} />
                ))}
            </datalist>
          </div>
          <span
            id={listId + '-coin-note'}
            className={errors.coins ? fieldErrorClass : fieldHintClass}
          >
            {errors.coins ?? f.coinsHint}
          </span>
        </div>
        <Select
          label={f.market}
          value={market}
          onChange={(e) => setMarket(e.target.value as MarketType | '')}
        >
          <option value="">{f.marketNone}</option>
          <option value="spot">{c.marketSpot}</option>
          <option value="futures">{c.marketFutures}</option>
        </Select>
        {!official && (
          <Select
            label={c.composerStance}
            value={sentiment}
            onChange={(e) => setSentiment(e.target.value as PostSentiment | '')}
          >
            <option value="">{f.marketNone}</option>
            <option value="BULLISH">{c.bullish}</option>
            <option value="BEARISH">{c.bearish}</option>
          </Select>
        )}
      </div>

      {!official && (
        <fieldset>
          <legend className={fieldLabelClass}>{f.media}</legend>
          <p className={classNames(fieldHintClass, 'mt-0 mb-2')}>
            {f.mediaHint}
          </p>
          {media.length > 0 && (
            <ul className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {media.map((item) => (
                <li
                  key={item.key}
                  className={classNames(
                    'relative overflow-hidden rounded-lg border bg-raised',
                    item.status === 'error'
                      ? 'border-negative-line'
                      : 'border-line',
                    item.kind === 'VIDEO' && 'col-span-2',
                  )}
                >
                  <div className="flex aspect-video items-center justify-center">
                    {item.preview ? (
                      <img
                        src={item.preview}
                        alt=""
                        className="size-full object-cover"
                        // A preview handed over by the Post dialog is gone after a reload.
                        onError={() =>
                          setMedia((items) =>
                            items.map((m) =>
                              m.key === item.key ? { ...m, preview: null } : m,
                            ),
                          )
                        }
                      />
                    ) : item.kind === 'IMAGE' ? (
                      <ImageIcon
                        size={22}
                        aria-hidden="true"
                        className="text-muted"
                      />
                    ) : (
                      <Video
                        size={22}
                        aria-hidden="true"
                        className="text-muted"
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 border-t border-line px-2 py-1.5 text-xs">
                    {item.status === 'uploading' && (
                      <Loader2
                        size={11}
                        aria-hidden="true"
                        className="animate-spin text-primary motion-reduce:animate-none"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate text-fg-2">
                      {item.status === 'uploading'
                        ? formatCopy(f.uploading, {
                            percent: Math.round(item.progress * 100),
                          })
                        : item.name}
                    </span>
                    <button
                      type="button"
                      aria-label={formatCopy(f.removeMedia, {
                        name: item.name,
                      })}
                      title={formatCopy(f.removeMedia, { name: item.name })}
                      onClick={() => removeMedia(item.key)}
                      className="rounded p-0.5 text-muted-dim hover:bg-raised-hover hover:text-negative"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </div>
                  {item.status === 'uploading' && (
                    <div
                      role="progressbar"
                      aria-label={item.name}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(item.progress * 100)}
                      className="absolute inset-x-0 top-0 h-0.5 bg-line"
                    >
                      <div
                        className="h-full bg-primary transition-[width]"
                        style={{ width: `${String(item.progress * 100)}%` }}
                      />
                    </div>
                  )}
                  {item.error && (
                    <p
                      role="alert"
                      className="px-2 pb-1.5 text-xs text-negative"
                    >
                      {item.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={hasVideo || images >= IMAGES_MAX}
              onClick={() => imageInput.current?.click()}
            >
              <ImagePlus size={13} aria-hidden="true" />
              {f.addImages}
            </Button>
            {videoAllowed ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={media.length > 0}
                onClick={() => videoInput.current?.click()}
              >
                <Video size={13} aria-hidden="true" />
                {f.addVideo}
              </Button>
            ) : (
              <Link
                to="/subscription"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-raised px-3 text-xs font-semibold text-muted-x no-underline hover:text-fg-2"
                title={f.videoLocked}
              >
                <Lock size={11} aria-hidden="true" />
                {f.addVideo}
                <span className="sr-only"> — {f.videoLocked}</span>
              </Link>
            )}
            {!videoAllowed && (
              <span className="text-xs text-muted-dim">{f.videoLocked}</span>
            )}
          </div>
          <input
            ref={imageInput}
            type="file"
            accept={IMAGE_TYPES}
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files, 'IMAGE');
              e.target.value = '';
            }}
          />
          <input
            ref={videoInput}
            type="file"
            accept={VIDEO_TYPES}
            hidden
            onChange={(e) => {
              addFiles(e.target.files, 'VIDEO');
              e.target.value = '';
            }}
          />
          {errors.media && (
            <span role="alert" className={fieldErrorClass}>
              {errors.media}
            </span>
          )}
        </fieldset>
      )}

      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          {f.cancel}
        </Button>
        <Button type="submit" disabled={pending || uploading}>
          {post ? f.save : f.publish}
        </Button>
      </div>
    </form>
  );
}
