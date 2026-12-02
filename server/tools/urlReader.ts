import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * Outbound-request safety (SSRF protection).
 * Used by the URL Reader tool, custom webhook tools and provider connection tests.
 *
 * Layers:
 *  1. validatePublicHttpUrl()    - synchronous string / IP-literal checks
 *  2. assertHostResolvesPublic() - resolves DNS and rejects names that point at private IPs
 *  3. safeFetch()                - re-validates every redirect hop, enforces timeout and a size cap
 *
 * Known residual risk: DNS can change between the check and the connection (DNS rebinding).
 * For a single-owner app this is low; for multi-tenant hosting pin the resolved IP via an HTTP agent.
 */

const METADATA_HOSTS = new Set(['169.254.169.254', '100.100.100.200', 'fd00:ec2::254', 'metadata.google.internal']);

function parseIPv4(ip: string): number[] | null {
  if (!net.isIPv4(ip)) return null;
  return ip.split('.').map(Number);
}

function parseIPv6(input: string): number[] | null {
  let ip = input.split('%')[0];
  if (!net.isIPv6(ip)) return null;

  // Embedded IPv4 tail (e.g. ::ffff:127.0.0.1) -> convert to two hextets
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const [head, rest] = ip.split('::');
  const headParts = head ? head.split(':') : [];
  const restParts = rest !== undefined && rest !== '' ? rest.split(':') : [];
  const missing = 8 - headParts.length - restParts.length;
  const hextets =
    rest === undefined
      ? headParts
      : [...headParts, ...Array(Math.max(missing, 0)).fill('0'), ...restParts];
  if (hextets.length !== 8) return null;

  const bytes: number[] = [];
  for (const h of hextets) {
    const v = parseInt(h || '0', 16);
    if (Number.isNaN(v) || v < 0 || v > 0xffff) return null;
    bytes.push(v >> 8, v & 0xff);
  }
  return bytes;
}

function isBlockedIPv4(p: number[]): boolean {
  const [a, b, c] = p;
  if (a === 0) return true; // "this" network
  if (a === 10) return true; // private
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast + reserved + broadcast
  return false;
}

/** True when the literal IP is loopback / private / link-local / reserved (v4 or v6, incl. mapped forms). */
export function isBlockedIp(ip: string): boolean {
  const v4 = parseIPv4(ip);
  if (v4) return isBlockedIPv4(v4);

  const b = parseIPv6(ip);
  if (!b) return true; // unparseable -> fail closed

  if (b.every((x) => x === 0)) return true; // ::
  if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return true; // ::1
  if ((b[0] & 0xfe) === 0xfc) return true; // fc00::/7 unique local
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true; // fe80::/10 link-local
  if (b[0] === 0xff) return true; // multicast

  const first10Zero = b.slice(0, 10).every((x) => x === 0);
  if (first10Zero && b[10] === 0xff && b[11] === 0xff) return isBlockedIPv4(b.slice(12)); // ::ffff:a.b.c.d
  if (b.slice(0, 12).every((x) => x === 0)) return isBlockedIPv4(b.slice(12)); // ::a.b.c.d (deprecated)
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && b.slice(4, 12).every((x) => x === 0)) {
    return isBlockedIPv4(b.slice(12)); // 64:ff9b::/96 NAT64
  }
  if (b[0] === 0x20 && b[1] === 0x02) return isBlockedIPv4(b.slice(2, 6)); // 2002::/16 6to4
  return false;
}

function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = stripBrackets(hostname.toLowerCase().trim());
  if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  if (net.isIP(lower)) return isBlockedIp(lower);
  return false;
}

export function validatePublicHttpUrl(rawUrl: string, allowLocalhost = false): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  const host = stripBrackets(parsed.hostname.toLowerCase());
  if (METADATA_HOSTS.has(host)) {
    throw new Error('Cloud metadata endpoints are blocked');
  }
  if (!allowLocalhost && isBlockedHostname(host)) {
    throw new Error(`Private or loopback address blocked: "${parsed.hostname}"`);
  }
  return parsed;
}

/** Resolves the hostname and rejects it if ANY address is private (catches names like localtest.me). */
export async function assertHostResolvesPublic(hostname: string): Promise<void> {
  const host = stripBrackets(hostname);
  if (net.isIP(host)) return; // already checked as a literal
  let addrs: Array<{ address: string }>;
  try {
    addrs = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`DNS lookup failed for "${hostname}"`);
  }
  if (addrs.length === 0) throw new Error(`DNS returned no addresses for "${hostname}"`);
  for (const a of addrs) {
    if (isBlockedIp(a.address)) {
      throw new Error(`Private or loopback address blocked: "${hostname}" resolves to ${a.address}`);
    }
  }
}

/** For provider base URLs used by chat calls: literal checks + DNS check (skipped only for explicit local providers). */
export async function assertSafeProviderUrl(rawUrl: string, allowLocalhost = false): Promise<URL> {
  const u = validatePublicHttpUrl(rawUrl, allowLocalhost);
  if (!allowLocalhost) await assertHostResolvesPublic(u.hostname);
  return u;
}

export interface SafeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  allowLocalhost?: boolean;
}

export interface SafeFetchResult {
  status: number;
  ok: boolean;
  url: string;
  text: string;
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      chunks.push(value.slice(0, value.byteLength - (total - maxBytes)));
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const allowLocalhost = Boolean(opts.allowLocalhost);
  const maxRedirects = opts.maxRedirects ?? 3;
  const maxBytes = opts.maxBytes ?? 1_000_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 8000);

  try {
    let current = rawUrl;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const safeUrl = validatePublicHttpUrl(current, allowLocalhost);
      if (!allowLocalhost) await assertHostResolvesPublic(safeUrl.hostname);

      const res = await fetch(safeUrl.toString(), {
        method: opts.method,
        headers: opts.headers,
        body: opts.body,
        signal: controller.signal,
        redirect: 'manual',
      });

      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, safeUrl).toString();
        await res.body?.cancel();
        continue;
      }

      const text = await readLimitedText(res, maxBytes);
      return { status: res.status, ok: res.ok, url: safeUrl.toString(), text };
    }
    throw new Error(`Too many redirects (limit ${maxRedirects})`);
  } finally {
    clearTimeout(timer);
  }
}

export async function readPublicUrlContent(rawUrl: string): Promise<{
  url: string;
  title: string;
  contentPreview: string;
}> {
  const res = await safeFetch(rawUrl, {
    headers: {
      'User-Agent': 'PersonalAI-URLReader/1.0',
      Accept: 'text/html,application/json,text/plain',
    },
    timeoutMs: 8000,
    maxBytes: 1_000_000,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while fetching URL`);
  }

  const raw = res.text;
  const hostname = new URL(res.url).hostname;
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : hostname;
  const stripped = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000);

  return { url: res.url, title, contentPreview: stripped };
}
