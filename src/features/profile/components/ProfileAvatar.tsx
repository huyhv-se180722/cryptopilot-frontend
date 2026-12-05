import { useId, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { fieldErrorClass } from '../../../components/ui/field-styles';
import { useCopy } from '../../../hooks/use-copy';
import { useToast } from '../../../hooks/use-toast';
import { formatCopy } from '../../../i18n/copy';
import { errorText } from '../../../i18n/messages';
import type { UserProfile } from '../../../types/domain';
import {
  useSaveCommunityProfile,
  useUploadProfileImage,
} from '../../community/hooks/use-member-profile-edit';
import { AuthorAvatar } from '../../community/components/PostParts';

/**
 * The avatar of the Profile tab (UC-06, D-99). The file goes straight to the
 * media storage and is saved at once through `PUT /me/community-profile`,
 * the only write of the avatar. That request replaces the whole member page,
 * so the introduction, link and banner the profile holds are sent unchanged.
 */
export function ProfileAvatar({
  profile,
  onSaved,
}: {
  profile: UserProfile;
  onSaved: () => void;
}) {
  const copy = useCopy();
  const p = copy.profile;
  const m = copy.community.member;
  const { show } = useToast();
  const upload = useUploadProfileImage();
  const save = useSaveCommunityProfile();
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null || save.state.status === 'pending';
  const hasAvatar = Boolean(profile.avatarPublicId || profile.avatarUrl);

  const store = async (avatarPublicId: string | null, message: string) => {
    const result = await save.run({
      bio: profile.bio,
      websiteUrl: profile.websiteUrl,
      avatarPublicId,
      bannerPublicId: profile.bannerPublicId,
    });
    if (result.status === 'success') {
      show({ tone: 'success', message });
      onSaved();
    } else if (result.status === 'error') {
      setError(errorText(copy, result.error));
    }
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setProgress(0);
    const result = await upload.run(file, (share) =>
      setProgress(Math.round(share * 100)),
    );
    setProgress(null);
    if (result.status === 'success') await store(result.data, p.avatarSaved);
    else if (result.status === 'error') setError(errorText(copy, result.error));
  };

  return (
    <div className="flex shrink-0 flex-col items-center gap-2 sm:w-32">
      <AuthorAvatar author={profile} size={84} />
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={m.avatar}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <div className="flex flex-wrap justify-center gap-1">
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={13} aria-hidden="true" />
          {progress !== null
            ? formatCopy(m.uploading, { percent: progress })
            : hasAvatar
              ? m.change
              : m.upload}
        </Button>
        {hasAvatar && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setError(null);
              void store(null, p.avatarRemoved);
            }}
          >
            <Trash2 size={13} aria-hidden="true" />
            {m.remove}
          </Button>
        )}
      </div>
      <span className="text-center text-xs text-muted-dim">
        {m.imageFormats}
      </span>
      {error && (
        <span role="alert" className={fieldErrorClass}>
          {error}
        </span>
      )}
    </div>
  );
}
