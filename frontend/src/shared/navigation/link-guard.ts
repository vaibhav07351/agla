/**
 * Guard for every link that opens the app (agla:// or a future App Link), applied before the
 * router parses it. Only known paths get through; query strings and fragments are dropped.
 * Agla never reads data from a link, so nothing legitimate is lost, and a crafted URL can
 * never reach the router's URL parser (see security/audit-allowlist.json).
 */
const ALLOWED_PATHS: ReadonlySet<string> = new Set(['/']);
const HOME = '/';
/** Anything longer is not a link we ever create. */
const MAX_LINK_LENGTH = 512;

export function guardIncomingPath(path: string): string {
  if (path.length > MAX_LINK_LENGTH) {
    return HOME;
  }
  const withoutScheme = path.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  const bare = withoutScheme.split(/[?#]/, 1)[0] ?? HOME;
  const normalised = bare === '' ? HOME : bare;
  return ALLOWED_PATHS.has(normalised) ? normalised : HOME;
}
