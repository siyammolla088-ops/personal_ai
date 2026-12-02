import type { ProviderProfile } from '../types';
import { resolveSecretRef } from '../storage/SupabaseRestAdapter';
import { assertSafeProviderUrl } from '../tools/urlReader';

export async function callAnthropicCompatible(params: {
  provider: ProviderProfile;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ content: string }> {
  const baseUrl = (params.provider.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  await assertSafeProviderUrl(baseUrl, Boolean(params.provider.allowLocalhost));

  const apiKey = resolveSecretRef(params.provider.authSecretRef);
  if (!apiKey) {
    throw new Error(
      `API secret missing for "${params.provider.name}". Set ANTHROPIC_API_KEY in server Secrets.`
    );
  }

  const res = await fetch(`${baseUrl}/messages`, {
    redirect: 'error',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 4096,
      system: params.systemPrompt,
      messages: params.messages,
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Anthropic API HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  const json = JSON.parse(text) as {
    content?: Array<{ type: string; text?: string }>;
  };

  const out = (json.content ?? [])
    .filter((c) => c.type === 'text' && c.text)
    .map((c) => c.text)
    .join('\n');

  return { content: out };
}
