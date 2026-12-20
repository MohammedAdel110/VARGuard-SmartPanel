const SAFE_UPLOAD_URL_RE = /^\/uploads\/[A-Za-z0-9._-]+$/;

/**
 * Strict URL sanitization & XSS-safe helpers.
 * Only relative filenames strictly matching `/^\/uploads\/[A-Za-z0-9._-]+$/` (with no `..`)
 * are allowed for engineer avatars, blocking traversal (`..`, `%2e%2e`), query strings, and fragments.
 */
export function sanitizePhotoUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!SAFE_UPLOAD_URL_RE.test(trimmed) || trimmed.includes('..')) {
    return null;
  }
  return trimmed;
}

/**
 * Extract 1-2 clean initials from English or Arabic engineer names (ignoring honorific prefixes).
 */
export function getInitials(fullName: string | null | undefined): string {
  if (!fullName) return 'VG';
  const cleaned = fullName
    .trim()
    .replace(/^(eng\.|dr\.|mr\.|ms\.|mrs\.|م\.|مهندس)\s*/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VG';
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  }
  const first = Array.from(parts[0])[0] ?? '';
  const second = Array.from(parts[parts.length - 1])[0] ?? '';
  return `${first}${second}`.toUpperCase();
}
