import { resolveSecretRef } from '../storage/SupabaseRestAdapter';
import type { ProviderProfile } from '../types';
import { safeFetch } from '../tools/urlReader';

export interface LiveModel {
  id: string;
  label: string;
  capabilities: Array<'text' | 'thinking' | 'tools' | 'search' | 'image' | 'video'>;
}

const cache = new Map<string, { at: number; models: LiveModel[] }>();
const TTL = 10 * 60_000;

function caps(id: string, extra: string[] = []): LiveModel['capabilities'] {
  const n = id.toLowerCase();
  if (/veo|video/.test(n)) return ['video'];
  if (/image|imagen|dall-e|gpt-image/.test(n)) return ['image'];
  const out: LiveModel['capabilities'] = ['text', 'tools'];
  if (/thinking|reason|o\d|r1|gemini-(2\.5|3|4)|claude/.test(n) || extra.includes('thinking')) out.push('thinking');
  if (n.startsWith('gemini')) out.push('search');
  return out;
}

const SKIP = /embed|tts|aqa|moderation|whisper|transcribe|audio|realtime|guard|rerank|babbage|davinci/i;

/** Models Google currently offers for this API key (so new AI Studio models appear without a code change). */
async function listGemini(): Promise<LiveModel[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return [];
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': key },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Gemini models list failed (HTTP ${res.status})`);
  const data = (await res.json()) as { models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[]; thinking?: boolean }> };
  return (data.models ?? [])
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      return (methods.includes('generateContent') || methods.includes('predictLongRunning') || methods.includes('predict')) && !SKIP.test(m.name);
    })
    .map((m) => {
      const id = m.name.replace(/^models\//, '');
      return { id, label: m.displayName || id, capabilities: caps(id, m.thinking ? ['thinking'] : []) };
    });
}

async function listOpenAICompatible(p: ProviderProfile): Promise<LiveModel[]> {
  const key = resolveSecretRef(p.authSecretRef);
  if (!p.baseUrl || !key) return [];
  const res = await safeFetch(`${p.baseUrl.replace(/\/+$/, '')}/models`, {
    headers: { Authorization: `Bearer ${key}` },
    timeoutMs: 10000,
    maxBytes: 3_000_000,
    allowLocalhost: Boolean(p.allowLocalhost),
  });
  if (!res.ok) throw new Error(`${p.name}: models list failed (HTTP ${res.status})`);
  const data = JSON.parse(res.text) as { data?: Array<{ id: string }> };
  return (data.data ?? []).filter((m) => !SKIP.test(m.id)).map((m) => ({ id: m.id, label: m.id, capabilities: caps(m.id) }));
}

async function listAnthropic(p: ProviderProfile): Promise<LiveModel[]> {
  const key = resolveSecretRef(p.authSecretRef);
  if (!key) return [];
  const res = await safeFetch(`${(p.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '')}/models?limit=100`, {
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    timeoutMs: 10000,
    maxBytes: 1_000_000,
  });
  if (!res.ok) throw new Error(`${p.name}: models list failed (HTTP ${res.status})`);
  const data = JSON.parse(res.text) as { data?: Array<{ id: string; display_name?: string }> };
  return (data.data ?? []).map((m) => ({ id: m.id, label: m.display_name || m.id, capabilities: caps(m.id) }));
}

export async function listLiveModels(providers: ProviderProfile[]) {
  const out: Record<string, LiveModel[]> = {};
  const errors: Record<string, string> = {};
  await Promise.all(
    providers
      .filter((p) => p.enabled)
      .map(async (p) => {
        const ck = `${p.id}|${p.baseUrl}|${p.authSecretRef?.length ?? 0}`;
        const hit = cache.get(ck);
        if (hit && Date.now() - hit.at < TTL) {
          out[p.id] = hit.models;
          return;
        }
        try {
          const models = p.kind === 'gemini' ? await listGemini() : p.kind === 'anthropic' ? await listAnthropic(p) : p.kind === 'openai-compatible' ? await listOpenAICompatible(p) : [];
          models.sort((a, b) => a.label.localeCompare(b.label));
          cache.set(ck, { at: Date.now(), models });
          out[p.id] = models;
        } catch (e) {
          errors[p.id] = e instanceof Error ? e.message : 'failed';
          out[p.id] = [];
        }
      })
  );
  return { models: out, errors, fetchedAt: new Date().toISOString() };
}
