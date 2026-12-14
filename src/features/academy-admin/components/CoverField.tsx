import { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import {
  fieldErrorClass,
  fieldHintClass,
  fieldLabelClass,
} from '../../../components/ui/field-styles';
import { useCopy } from '../../../hooks/use-copy';
import { formatCopy } from '../../../i18n/copy';
import { academyAdminErrorText } from '../academy-admin-errors';
import { useUploadCover } from '../hooks/use-academy-admin';

/**
 * The cover photo of a lesson (T-114): the Admin picks an image, the
 * browser uploads it straight to the media storage with a form the backend
 * signs, and the stored photo's address becomes the lesson's
 * `coverImageUrl` when the lesson is saved. A 16:9 preview, replace and
 * remove. The backend keeps only a photo of its own storage.
 */
export function CoverField({
  value,
  error,
  onChange,
  onBusy,
}: {
  value: string;
  error?: string | undefined;
  onChange: (address: string) => void;
  /** True while an upload runs, so the form waits before saving. */
  onBusy: (busy: boolean) => void;
}) {
  const copy = useCopy();
  const t = copy.academyAdmin;
  const upload = useUploadCover();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const id = useId();

  async function pick(file: File) {
    setFailure(null);
    setProgress(0);
    onBusy(true);
    const result = await upload.run(file, setProgress);
    setProgress(null);
    onBusy(false);
    if (result.status === 'success') onChange(result.data);
    else if (result.status === 'error')
      setFailure(academyAdminErrorText(copy, result.error));
  }

  const note = failure ?? error;
  return (
    <div>
      <span id={id + '-label'} className={fieldLabelClass}>
        {t.coverImageUrl}
      </span>
      {value && (
        <img
          src={value}
          alt={t.coverPreview}
          className="mb-2 aspect-video w-full max-w-md rounded-lg border border-line object-cover"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-labelledby={id + '-label'}
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pick(file);
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={progress !== null}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={14} aria-hidden="true" />
          {value ? t.coverReplace : t.coverUpload}
        </Button>
        {value && (
          <Button
            variant="secondary"
            size="sm"
            disabled={progress !== null}
            onClick={() => onChange('')}
          >
            <Trash2 size={14} aria-hidden="true" />
            {t.coverRemove}
          </Button>
        )}
        {progress !== null && (
          <span role="status" className="text-xs text-muted-dim">
            {formatCopy(t.coverUploading, {
              percent: Math.round(progress * 100),
            })}
          </span>
        )}
      </div>
      <span
        role={failure ? 'alert' : undefined}
        className={note ? fieldErrorClass : fieldHintClass}
      >
        {note ?? t.coverImageUrlHint}
      </span>
    </div>
  );
}
