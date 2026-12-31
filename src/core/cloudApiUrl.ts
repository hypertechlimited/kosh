const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Validates and normalizes an optional external Kosh Cloud API base URL.
 * Rejects plaintext HTTP except for loopback development hosts so credentials
 * are never sent unencrypted over the network.
 */
export function normalizeCloudApiBaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLoopbackHttp = parsed.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(parsed.hostname);
    if (!isHttps && !isLoopbackHttp) return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function buildCloudApiUrl(apiPath: string, baseUrl = ''): string {
  const normalizedBase = normalizeCloudApiBaseUrl(baseUrl);
  const pathPart = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  return `${normalizedBase}${pathPart}`;
}

export function isStaticGithubPagesHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return lower === 'github.io' || lower.endsWith('.github.io');
}

export function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const allowed = new Set<string>();
  if (!raw) return allowed;
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === '*') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOCAL_HTTP_HOSTS.has(parsed.hostname))) {
        allowed.add(parsed.origin);
      }
    } catch {
      // skip malformed origin entries
    }
  }
  return allowed;
}
