// Upstream access to Coingecko. The key goes in a request header (never the URL), and only to
// one of the two official API hosts: a misconfigured base URL can't send the key elsewhere.

export interface UpstreamConfig {
  base: string;
  header: 'x-cg-pro-api-key' | 'x-cg-demo-api-key';
  key: string;
}

const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const DEMO_BASE = 'https://api.coingecko.com/api/v3';
const TIMEOUT_MS = 8000;

export class ConfigError extends Error {}

export function upstreamConfig(env: { COINGECKO_API_KEY?: string; COINGECKO_API_BASE?: string }): UpstreamConfig {
  const key = env.COINGECKO_API_KEY?.trim();
  if (!key) throw new ConfigError('COINGECKO_API_KEY is not set');
  const base = (env.COINGECKO_API_BASE?.trim() || PRO_BASE).replace(/\/+$/, '');
  if (base === PRO_BASE) return { base, header: 'x-cg-pro-api-key', key };
  if (base === DEMO_BASE) return { base, header: 'x-cg-demo-api-key', key };
  throw new ConfigError('COINGECKO_API_BASE must be the official pro or demo API base');
}

export interface UpstreamResult {
  /** HTTP status, or 0 when the request failed before a response (network error / timeout). */
  status: number;
  text: string;
  retryAfter: string | null;
}

export async function fetchUpstream(cfg: UpstreamConfig, path: string): Promise<UpstreamResult> {
  try {
    const res = await fetch(cfg.base + path, {
      headers: { [cfg.header]: cfg.key, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: res.status, text: await res.text(), retryAfter: res.headers.get('retry-after') };
  } catch {
    return { status: 0, text: '', retryAfter: null };
  }
}
