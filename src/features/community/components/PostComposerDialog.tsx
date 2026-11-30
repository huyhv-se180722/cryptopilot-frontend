import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ImagePlus,
  Loader2,
  Lock,
  Maximize2,
  Smile,
  TrendingDown,
  TrendingUp,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../../../hooks/use-auth';
import { usePlanFeature } from '../../../hooks/use-entitlement';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import { problemOf } from '../../../services/api/errors';
import type {
  PostMediaKind,
  PostMediaRef,
  PostSentiment,
} from '../../../types/domain';
import { classNames } from '../../../utils/class-names';
import { toFixedDecimal } from '../../../utils/decimal-format';
import { useMediaUpload, useSavePost } from '../hooks/use-community';
import { useCoinPrices } from './coin-prices';
import { composerDraftState } from './composer-draft';
import { cashtagsOf, handleOf } from './post-format';
import { AuthorAvatar } from './PostParts';

const TITLE = { min: 5, max: 150 };
const CONTENT_MAX = 10_000;
const COINS_MAX = 5;
const IMAGES_MAX = 4;
const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';
const VIDEO_TYPES = 'video/mp4,video/webm';
const SUGGESTIONS_MAX = 8;
/** The cashtag being typed right before the caret: `$` and 0-10 letters. */
const TYPING_TAG = /(^|[^A-Za-z0-9$])\$([A-Za-z0-9]{0,10})$/;
const EMOJIS = ['🚀', '📈', '📉', '🔥', '💎', '🐂', '🐻', '👀', '🤔', '✅'];

interface Upload {
  key: string;
  kind: PostMediaKind;
  preview: string;
  progress: number;
  ref: PostMediaRef | null;
  error: string | null;
  controller: AbortController;
}

/**
 * The Post dialog of CoinMarketCap Community (SCR-26 in short, D-99): the
 * title the author writes, the text, Bullish or Bearish, up to four
 * images or one video (PRO and PREMIUM; locked on Free) and emoji. Coins
 * are the `$` cashtags of the text. A market or more room is in the full
 * editor.
 */
export function PostComposerDialog({
  open,
  onClose,
  onPublished,
}: {
  open: boolean;
  onClose: () => void;
  /** After the post is published, e.g. to show it on top of Latest. */
  onPublished?: () => void;
}) {
  const copy = useCopy();
  const c = copy.community;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      className="m-auto w-[calc(100vw-32px)] max-w-2xl rounded-2xl border border-line-strong bg-surface p-6 text-fg shadow-overlay backdrop:bg-(--cp-backdrop) backdrop:backdrop-blur-sm sm:p-8"
    >
      <div className="mb-5 flex items-center justify-between">
        <h2 id={titleId} className="text-xl font-bold text-fg">
          {c.composerTitle}
        </h2>
        <button
          type="button"
          aria-label={copy.common.close}
          onClick={onClose}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-x hover:bg-raised hover:text-fg-2"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {open && (
        <Composer
          onExpand={onClose}
          onDone={() => {
            onClose();
            onPublished?.();
          }}
        />
      )}
    </dialog>
  );
}

function Composer({
  onDone,
  onExpand,
}: {
  onDone: () => void;
  /** After the draft went to the full editor: closes the dialog. */
  onExpand: () => void;
}) {
  const navigate = useNavigate();
  const copy = useCopy();
  const c = copy.community;
  const f = c.form;
  const { show } = useToast();
  const user = useAuth().session?.user;
  const { quotes } = useCoinPrices();
  const save = useSavePost();
  const upload = useMediaUpload();
  const files = useRef<HTMLInputElement>(null);
  const videoFile = useRef<HTMLInputElement>(null);
  // Video posts follow the plan (BR-43), read from billing: locked on FREE;
  // a plan not known yet leaves the choice to the backend (MSG29).
  const videoAllowed = usePlanFeature('VIDEO_POST') !== 'locked';
  const text = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  // Where the caret goes once a chosen coin is in the text. It is placed in a
  // layout effect, before the browser paints and before the next keystroke;
  // an animation frame ran too late on a slow machine, after the next letter
  // had already been typed, and pulled the caret back behind that letter.
  const placeCaret = useRef<number | null>(null);
  const [picked, setPicked] = useState(0);
  const [pickerClosed, setPickerClosed] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [sentiment, setSentiment] = useState<PostSentiment | null>(null);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [emoji, setEmoji] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An expand that would drop running or failed uploads asks once first.
  const [expandWarned, setExpandWarned] = useState(false);
  // Previews handed to the full editor, which releases them instead.
  const handedOver = useRef(new Set<string>());

  // Object URLs are released when the dialog closes.
  const live = useRef(uploads);
  useEffect(() => {
    live.current = uploads;
  }, [uploads]);
  useEffect(
    () => () => {
      for (const item of live.current) {
        if (handedOver.current.has(item.key)) continue;
        item.controller.abort();
        URL.revokeObjectURL(item.preview);
      }
    },
    [],
  );

  const tagged = cashtagsOf(content);
  const coins =
    quotes.size === 0 ? tagged : tagged.filter((coin) => quotes.has(coin));
  const uploading = uploads.some((u) => !u.ref && !u.error);
  const hasVideo = uploads.some((u) => u.kind === 'VIDEO');

  // The coins offered while a `$` tag is typed: listed Spot coins whose
  // symbol or name starts with what follows the `$`.
  const typing = TYPING_TAG.exec(content.slice(0, caret));
  const query = typing ? (typing[2] ?? '').toUpperCase() : null;
  const suggestions =
    query === null || pickerClosed
      ? []
      : [...quotes.values()]
          .filter(
            (q) =>
              q.coin.startsWith(query) ||
              (q.pair.baseAssetName ?? '').toUpperCase().startsWith(query),
          )
          .slice(0, SUGGESTIONS_MAX);
  const active = Math.min(picked, Math.max(0, suggestions.length - 1));

  function track() {
    const area = text.current;
    if (area) setCaret(area.selectionStart);
  }

  function choose(coin: string) {
    const area = text.current;
    if (!typing || !area) return;
    const start = caret - (typing[2] ?? '').length - 1;
    const next =
      content.slice(0, start) + '$' + coin + ' ' + content.slice(caret);
    const at = start + coin.length + 2;
    placeCaret.current = at;
    setContent(next);
    setCaret(at);
    setPicked(0);
  }

  useLayoutEffect(() => {
    const at = placeCaret.current;
    const area = text.current;
    if (at === null || !area) return;
    placeCaret.current = null;
    area.focus();
    area.setSelectionRange(at, at);
  }, [content]);

  function onTextKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setPicked((active + step + suggestions.length) % suggestions.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      const coin = suggestions[active]?.coin;
      if (coin) {
        event.preventDefault();
        choose(coin);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setPickerClosed(true);
    }
  }
  const name = user?.displayName ?? c.noName;

  function patch(key: string, change: Partial<Upload>) {
    setUploads((items) =>
      items.map((item) => (item.key === key ? { ...item, ...change } : item)),
    );
  }

  /** A post holds up to four images or one video, never both (BR-44). */
  function addFiles(list: FileList | null, kind: PostMediaKind = 'IMAGE') {
    if (!list || list.length === 0) return;
    if (kind === 'VIDEO' ? uploads.length > 0 : hasVideo)
      return setError(f.mixNotAllowed);
    const room = kind === 'VIDEO' ? 1 : IMAGES_MAX - uploads.length;
    if (kind === 'IMAGE' && list.length > room) setError(f.tooManyImages);
    for (const file of [...list].slice(0, Math.max(0, room))) {
      const key = crypto.randomUUID();
      const controller = new AbortController();
      const preview = URL.createObjectURL(file);
      setUploads((items) => [
        ...items,
        { key, kind, preview, progress: 0, ref: null, error: null, controller },
      ]);
      upload(
        file,
        kind,
        (share) => patch(key, { progress: share }),
        controller.signal,
      ).then(
        (done) => patch(key, { ref: done }),
        (failure: unknown) => {
          if (!controller.signal.aborted)
            patch(key, { error: errorText(copy, failure) });
        },
      );
    }
  }

  function remove(key: string) {
    setUploads((items) => {
      const item = items.find((u) => u.key === key);
      item?.controller.abort();
      if (item) URL.revokeObjectURL(item.preview);
      return items.filter((u) => u.key !== key);
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (cleanTitle.length < TITLE.min || cleanTitle.length > TITLE.max)
      return setError(f.titleLength);
    if (cleanContent.length < 1) return setError(f.contentLength);
    if (coins.length > COINS_MAX) return setError(c.composerTooManyCoins);
    if (uploading) return setError(f.waitUploads);
    setError(null);
    const result = await save.run({
      title: cleanTitle,
      content: cleanContent,
      market: null,
      coins,
      media: uploads.flatMap((u) => (u.ref ? [u.ref] : [])),
      sentiment,
    });
    if (result.status === 'success') {
      show({ tone: 'success', message: c.composerPublished });
      onDone();
    } else if (result.status === 'error') {
      const fields = problemOf(result.error)?.fieldErrors ?? {};
      setError(
        fields.title
          ? f.titleLength
          : fields.content
            ? f.contentLength
            : fields.coins
              ? f.coinsInvalid
              : errorText(copy, result.error),
      );
    }
  }

  /** Opens /community/new with what was written here (title, text, stance, coins, uploaded images). */
  function expand() {
    const lost = uploads.some((u) => !u.ref);
    if (lost && !expandWarned) {
      setExpandWarned(true);
      return setError(c.composerExpandDropsUploads);
    }
    const kept = uploads.filter((u) => u.ref);
    // The editor draws an image preview; a video is shown by its icon there.
    for (const u of kept) if (u.kind === 'IMAGE') handedOver.current.add(u.key);
    navigate('/community/new', {
      state: composerDraftState({
        title,
        content,
        sentiment,
        coins,
        media: kept.flatMap((u) =>
          u.ref
            ? [{ ref: u.ref, preview: u.kind === 'IMAGE' ? u.preview : null }]
            : [],
        ),
      }),
    });
    onExpand();
  }

  const stance = (value: PostSentiment) =>
    setSentiment((current) => (current === value ? null : value));

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <div className="flex items-start gap-3">
        <AuthorAvatar
          author={{ displayName: user?.displayName ?? null, avatarUrl: null }}
          size={40}
        />
        <div className="min-w-0 flex-1">
          <p className="mt-2 text-base">
            <span className="font-semibold text-fg">{name}</span>{' '}
            <span className="text-muted-x">
              {handleOf(user?.displayName ?? null)}
            </span>
          </p>
        </div>
      </div>
      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between">
          <label
            htmlFor={listId + '-title'}
            className="text-xs font-semibold text-fg-2"
          >
            {f.title}
          </label>
          <span className="font-mono text-xs text-muted-x">
            {title.trim().length}/{TITLE.max}
          </span>
        </div>
        <input
          id={listId + '-title'}
          placeholder={c.composerTitlePlaceholder}
          value={title}
          maxLength={TITLE.max}
          onChange={(e) => setTitle(e.target.value)}
          className="h-11 w-full rounded-xl border border-line bg-raised px-4 text-sm font-semibold text-fg placeholder:font-normal placeholder:text-muted-x focus:border-primary-line focus:outline-none"
        />
      </div>
      <div className="relative mt-3">
        <label
          htmlFor={listId + '-content'}
          className="mb-1.5 block text-xs font-semibold text-fg-2"
        >
          {f.content}
        </label>
        <textarea
          id={listId + '-content'}
          ref={text}
          placeholder={c.composerPlaceholder}
          value={content}
          maxLength={CONTENT_MAX}
          rows={5}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          aria-controls={listId + '-coins'}
          {...(suggestions.length > 0
            ? {
                'aria-activedescendant':
                  listId + '-coin-' + (suggestions[active]?.coin ?? ''),
              }
            : {})}
          onChange={(e) => {
            setContent(e.target.value);
            setCaret(e.target.selectionStart);
            setPickerClosed(false);
            setPicked(0);
          }}
          onKeyDown={onTextKey}
          onKeyUp={track}
          onClick={track}
          onBlur={() => setPickerClosed(true)}
          onFocus={() => setPickerClosed(false)}
          className="block min-h-32 w-full resize-y rounded-xl border border-line bg-raised px-4 py-3 text-sm leading-relaxed text-fg placeholder:text-muted-x focus:border-primary-line focus:outline-none"
        />
        {suggestions.length > 0 && (
          <ul
            id={listId + '-coins'}
            role="listbox"
            aria-label={c.composerCoinPicker}
            className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-line-strong bg-surface py-1 shadow-(--cp-shadow-panel)"
          >
            {suggestions.map((q, index) => {
              const change = q.ticker?.changePercent24h ?? null;
              const up = change !== null && !change.startsWith('-');
              return (
                <li
                  key={q.coin}
                  id={listId + '-coin-' + q.coin}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(e) => {
                    // Keeps the focus in the text, so the list stays open.
                    e.preventDefault();
                    choose(q.coin);
                  }}
                  onMouseEnter={() => setPicked(index)}
                  className={classNames(
                    'flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs',
                    index === active ? 'bg-primary-soft' : 'hover:bg-raised',
                  )}
                >
                  {q.pair.logoUrl ? (
                    <img
                      src={q.pair.logoUrl}
                      alt=""
                      className="size-5 rounded-full"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="flex size-5 items-center justify-center rounded-full bg-raised text-xs font-bold text-fg-2"
                    >
                      {q.coin.slice(0, 3)}
                    </span>
                  )}
                  <span className="font-semibold text-fg">${q.coin}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-x">
                    {q.pair.baseAssetName ?? ''}
                  </span>
                  {change !== null && (
                    <span
                      className={classNames(
                        'font-mono text-xs',
                        up ? 'text-positive' : 'text-negative',
                      )}
                    >
                      {up ? '+' : '-'}
                      {toFixedDecimal(change.replace(/^-/, ''), 2)}%
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {uploads.length > 0 && (
        <ul className="mt-3 grid grid-cols-4 gap-2">
          {uploads.map((item) => (
            <li
              key={item.key}
              className={classNames(
                'relative overflow-hidden rounded-lg border border-line',
                item.kind === 'VIDEO' && 'col-span-4',
              )}
            >
              {item.kind === 'VIDEO' ? (
                <video
                  src={item.preview}
                  muted
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={f.addVideo}
                  className="aspect-video w-full bg-black object-contain"
                />
              ) : (
                <img
                  src={item.preview}
                  alt=""
                  className="aspect-square w-full object-cover"
                />
              )}
              {!item.ref && !item.error && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-white">
                  <Loader2
                    size={14}
                    aria-hidden="true"
                    className="mr-1 animate-spin"
                  />
                  {Math.round(item.progress * 100)}%
                </span>
              )}
              {item.error && (
                <span className="absolute inset-x-0 bottom-0 bg-negative/90 px-1 py-0.5 text-xs text-white">
                  {item.error}
                </span>
              )}
              <button
                type="button"
                aria-label={formatCopy(f.removeMedia, { name: '' })}
                onClick={() => remove(item.key)}
                className="absolute top-1 right-1 inline-flex size-6 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 min-h-4 text-xs text-muted-dim">
        {coins.length > 0
          ? formatCopy(c.composerCoins, {
              coins: coins.map((coin) => '$' + coin).join(' '),
            })
          : c.composerCashtagHint}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-xs text-negative">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label={c.composerStance}
          className="flex overflow-hidden rounded-lg border border-line"
        >
          <button
            type="button"
            aria-pressed={sentiment === 'BULLISH'}
            onClick={() => stance('BULLISH')}
            className={classNames(
              'inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-semibold transition-colors duration-150',
              sentiment === 'BULLISH'
                ? 'bg-positive-soft text-positive'
                : 'text-fg-2 hover:bg-raised',
            )}
          >
            <TrendingUp
              size={15}
              aria-hidden="true"
              className="text-positive"
            />
            {c.bullish}
          </button>
          <button
            type="button"
            aria-pressed={sentiment === 'BEARISH'}
            onClick={() => stance('BEARISH')}
            className={classNames(
              'inline-flex h-10 items-center gap-1.5 border-l border-line px-3.5 text-xs font-semibold transition-colors duration-150',
              sentiment === 'BEARISH'
                ? 'bg-negative-soft text-negative'
                : 'text-fg-2 hover:bg-raised',
            )}
          >
            <TrendingDown
              size={15}
              aria-hidden="true"
              className="text-negative"
            />
            {c.bearish}
          </button>
        </div>
        <input
          ref={files}
          type="file"
          accept={IMAGE_TYPES}
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          aria-label={c.composerImage}
          title={c.composerImage}
          disabled={hasVideo || uploads.length >= IMAGES_MAX}
          onClick={() => files.current?.click()}
          className="inline-flex size-9 items-center justify-center rounded-lg text-fg-2 hover:bg-raised disabled:opacity-40"
        >
          <ImagePlus size={19} aria-hidden="true" />
        </button>
        <input
          ref={videoFile}
          type="file"
          accept={VIDEO_TYPES}
          hidden
          onChange={(e) => {
            addFiles(e.target.files, 'VIDEO');
            e.target.value = '';
          }}
        />
        {videoAllowed ? (
          <button
            type="button"
            aria-label={f.addVideo}
            title={f.addVideo}
            disabled={uploads.length > 0}
            onClick={() => videoFile.current?.click()}
            className="inline-flex size-9 items-center justify-center rounded-lg text-fg-2 hover:bg-raised disabled:opacity-40"
          >
            <Video size={19} aria-hidden="true" />
          </button>
        ) : (
          // Free plan: shown locked, as in the full editor (Video posts need a paid plan).
          <button
            type="button"
            aria-label={f.addVideo + ' — ' + f.videoLocked}
            aria-disabled="true"
            title={f.videoLocked}
            onClick={() => setError(f.videoLocked)}
            className="relative inline-flex size-9 cursor-not-allowed items-center justify-center rounded-lg text-muted-x opacity-60"
          >
            <Video size={19} aria-hidden="true" />
            <Lock
              size={10}
              aria-hidden="true"
              className="absolute right-1 bottom-1"
            />
          </button>
        )}
        <div className="relative">
          <button
            type="button"
            aria-label={c.composerEmoji}
            title={c.composerEmoji}
            aria-expanded={emoji}
            onClick={() => setEmoji((v) => !v)}
            className="inline-flex size-9 items-center justify-center rounded-lg text-fg-2 hover:bg-raised"
          >
            <Smile size={19} aria-hidden="true" />
          </button>
          {emoji && (
            <div className="absolute bottom-full left-0 z-10 mb-1 grid w-44 grid-cols-5 gap-1 rounded-xl border border-line-strong bg-surface p-2 shadow-(--cp-shadow-panel)">
              {EMOJIS.map((each) => (
                <button
                  key={each}
                  type="button"
                  onClick={() => {
                    setContent((text) => text + each);
                    setEmoji(false);
                  }}
                  className="rounded-md p-1 text-base hover:bg-raised"
                >
                  {each}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={expand}
          title={c.composerFullEditor}
          aria-label={c.composerFullEditor}
          className="inline-flex size-9 items-center justify-center rounded-lg text-fg-2 hover:bg-raised"
        >
          <Maximize2 size={17} aria-hidden="true" />
        </button>
        <button
          type="submit"
          disabled={save.pending}
          className="ml-auto inline-flex h-11 min-w-24 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-white hover:enabled:opacity-90 disabled:opacity-50"
        >
          {c.composerPost}
        </button>
      </div>
    </form>
  );
}
