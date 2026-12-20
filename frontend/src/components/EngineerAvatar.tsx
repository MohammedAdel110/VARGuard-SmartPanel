import { useEffect, useState } from 'react';
import { getInitials, sanitizePhotoUrl } from '../utils/safety';
import { resolveApiUrl } from '../utils/serverUrl';

interface EngineerAvatarProps {
  name: string | null | undefined;
  photoUrl: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  ringColor?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-14 h-14 text-base',
};

/**
 * XSS-safe engineer avatar renderer.
 * Strictly validates that `photoUrl` starts with `/uploads/` and cleanly falls back to initials on error.
 */
export function EngineerAvatar({
  name,
  photoUrl,
  size = 'md',
  ringColor,
}: EngineerAvatarProps) {
  const safeUrl = sanitizePhotoUrl(photoUrl);
  const resolvedPhotoUrl = safeUrl ? resolveApiUrl(safeUrl) : null;
  const [imgFailed, setImgFailed] = useState<boolean>(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedPhotoUrl]);

  const initials = getInitials(name);
  const sizeClass = SIZE_CLASSES[size];

  if (resolvedPhotoUrl && !imgFailed) {
    return (
      <img
        src={resolvedPhotoUrl}
        alt={name || 'Authorized Engineer'}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-xl object-cover shrink-0 border`}
        style={{
          borderColor: ringColor || 'var(--vg-border-strong)',
          backgroundColor: 'var(--vg-surface-subtle)',
        }}
      />
    );
  }

  return (
    <div
      aria-label={name || 'Engineer'}
      className={`${sizeClass} rounded-xl shrink-0 flex items-center justify-center font-bold tracking-tight border select-none`}
      style={{
        borderColor: ringColor || 'rgba(0, 94, 255, 0.28)',
        backgroundImage: 'linear-gradient(135deg, rgba(0, 94, 255, 0.16), rgba(0, 220, 255, 0.12))',
        color: '#005EFF',
      }}
    >
      {initials}
    </div>
  );
}
