import { resolveSecretRef } from '../storage/SupabaseRestAdapter';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export async function runExternalWebSearch(
  query: string,
  config: { engine: 'gemini-grounding' | 'tavily' | 'serper' | 'brave' | 'duckduckgo'; apiKeyRef?: string }
): Promise<{ engine: string; results: SearchResultItem[]; note?: string }> {
  const q = query.trim();
  if (!q) throw new Error('Search query cannot be empty');

  const apiKey = resolveSecretRef(config.apiKeyRef);

  if (config.engine === 'tavily') {
    const key = apiKey || process.env.TAVILY_API_KEY || '';
    if (!key) throw new Error('TAVILY_API_KEY is not configured');
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: key, query: q, max_results: 5 }),
    });
    if (!res.ok) throw new Error(`Tavily error (${res.status})`);
    const data = (await res.json()) as { results?: Array<{ title: string; url: string; content: string }> };
    return {
      engine: 'tavily',
      results: (data.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content })),
    };
  }

  if (config.engine === 'serper') {
    const key = apiKey || process.env.SERPER_API_KEY || '';
    if (!key) throw new Error('SERPER_API_KEY is not configured');
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-KEY': key },
      body: JSON.stringify({ q, num: 5 }),
    });
    if (!res.ok) throw new Error(`Serper error (${res.status})`);
    const data = (await res.json()) as { organic?: Array<{ title: string; link: string; snippet: string }> };
    return {
      engine: 'serper',
      results: (data.organic ?? []).map((r) => ({ title: r.title, url: r.link, snippet: r.snippet })),
    };
  }

  if (config.engine === 'brave') {
    const key = apiKey || process.env.BRAVE_SEARCH_API_KEY || '';
    if (!key) throw new Error('BRAVE_SEARCH_API_KEY is not configured');
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=5`, {
      headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Brave Search error (${res.status})`);
    const data = (await res.json()) as { web?: { results?: Array<{ title: string; url: string; description: string }> } };
    return {
      engine: 'brave',
      results: (data.web?.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.description })),
    };
  }

  // DuckDuckGo Instant Answer API fallback (no API key required)
  const ddgRes = await fetch(
    `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`
  );
  if (!ddgRes.ok) throw new Error(`DuckDuckGo fallback error (${ddgRes.status})`);
  const ddg = (await ddgRes.json()) as {
    AbstractText?: string;
    AbstractURL?: string;
    Heading?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  };

  const results: SearchResultItem[] = [];
  if (ddg.AbstractText && ddg.AbstractURL) {
    results.push({
      title: ddg.Heading || q,
      url: ddg.AbstractURL,
      snippet: ddg.AbstractText,
    });
  }
  for (const item of ddg.RelatedTopics ?? []) {
    if (item.Text && item.FirstURL && results.length < 5) {
      results.push({
        title: item.Text.slice(0, 72),
        url: item.FirstURL,
        snippet: item.Text,
      });
    }
  }
  return {
    engine: 'duckduckgo',
    results,
    note: results.length === 0 ? 'No instant answer returned; switch to Gemini Search Grounding or Tavily/Serper for full web results.' : undefined,
  };
}


/* ---------------------------------------------------------------------------------------------
 * Search failover chain.
 * Order: (1) the model's own search (Gemini Google Search grounding, handled in the runner), then
 * the configured preferred engine, then Tavily -> Serper -> Brave -> DuckDuckGo.
 * Engines without a key on the server are skipped. When one reports its limit/quota is used up
 * (HTTP 429/402/403/432/433) it is parked for 15 minutes and the next engine is tried.
 * ------------------------------------------------------------------------------------------- */
const CHAIN = ['tavily', 'serper', 'brave', 'duckduckgo'] as const;
type ChainEngine = (typeof CHAIN)[number];
const parkedUntil = new Map<string, number>();

const ENV_KEY: Record<string, string> = { tavily: 'TAVILY_API_KEY', serper: 'SERPER_API_KEY', brave: 'BRAVE_SEARCH_API_KEY' };

export function searchKeyStatus(): { tavily: boolean; serper: boolean; brave: boolean } {
  return { tavily: !!process.env.TAVILY_API_KEY, serper: !!process.env.SERPER_API_KEY, brave: !!process.env.BRAVE_SEARCH_API_KEY };
}

export function isQuotaError(message: string): boolean {
  return /\((429|402|403|432|433)\)|quota|limit|exhaust|credits/i.test(message);
}

export async function runSearchChain(
  query: string,
  preferred?: string
): Promise<{ engine: string; results: SearchResultItem[]; note?: string }> {
  const first = (CHAIN as readonly string[]).includes(preferred ?? '') ? [preferred as ChainEngine] : [];
  const order: ChainEngine[] = [...first, ...CHAIN.filter((e) => !first.includes(e))];
  const tried: string[] = [];

  for (const engine of order) {
    if (engine !== 'duckduckgo' && !process.env[ENV_KEY[engine]]) continue; // not configured on this server
    if ((parkedUntil.get(engine) ?? 0) > Date.now()) {
      tried.push(`${engine}: limit reached, skipped`);
      continue;
    }
    try {
      const out = await runExternalWebSearch(query, { engine });
      if (out.results.length > 0 || engine === 'duckduckgo') {
        return tried.length ? { ...out, note: `Used ${engine} after: ${tried.join('; ')}` } : out;
      }
      tried.push(`${engine}: no results`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      tried.push(`${engine}: ${msg}`);
      if (isQuotaError(msg)) parkedUntil.set(engine, Date.now() + 15 * 60_000);
    }
  }
  throw new Error(`All search providers failed or are out of quota. ${tried.join(' | ')}`);
}
