import type { ProviderProfile } from '../types';
import { resolveSecretRef } from '../storage/SupabaseRestAdapter';
import { assertSafeProviderUrl } from '../tools/urlReader';

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

export async function callOpenAICompatible(params: {
  provider: ProviderProfile;
  model: string;
  messages: OpenAIMessage[];
  tools?: Array<{
    type: 'function';
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>;
}): Promise<{
  content: string;
  toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }>;
}> {
  const baseUrl = (params.provider.baseUrl || '').replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error(`Base URL is missing for provider "${params.provider.name}"`);
  }

  await assertSafeProviderUrl(baseUrl, Boolean(params.provider.allowLocalhost));
  const token = resolveSecretRef(params.provider.authSecretRef);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    const headerName = params.provider.authHeaderName?.trim() || 'Authorization';
    headers[headerName] = headerName.toLowerCase() === 'authorization' ? `Bearer ${token}` : token;
  }

  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const body: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
  };
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(endpoint, {
      redirect: 'error',
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Provider "${params.provider.name}" returned HTTP ${res.status}: ${text.slice(0, 300)}`);
    }

    const json = JSON.parse(text) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{
            id: string;
            function: { name: string; arguments: string };
          }>;
        };
      }>;
    };

    const msg = json.choices?.[0]?.message;
    const parsedCalls = (msg?.tool_calls ?? []).map((tc) => {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        args = { raw: tc.function.arguments };
      }
      return { id: tc.id, name: tc.function.name, args };
    });

    return {
      content: msg?.content ?? '',
      toolCalls: parsedCalls.length > 0 ? parsedCalls : undefined,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateOpenAIImage(params: {
  provider: ProviderProfile;
  model: string;
  prompt: string;
}): Promise<{ dataUrl: string; revisedPrompt?: string }> {
  const baseUrl = (params.provider.baseUrl || '').replace(/\/+$/, '');
  await assertSafeProviderUrl(baseUrl, Boolean(params.provider.allowLocalhost));
  const token = resolveSecretRef(params.provider.authSecretRef);
  if (!token) {
    throw new Error(`API secret is required for image generation on "${params.provider.name}"`);
  }

  const res = await fetch(`${baseUrl}/images/generations`, {
    redirect: 'error',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      model: params.model,
      prompt: params.prompt,
      n: 1,
      response_format: 'b64_json',
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Image API returned HTTP ${res.status}: ${text.slice(0, 260)}`);
  }

  const json = JSON.parse(text) as {
    data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
  };
  const first = json.data?.[0];
  if (first?.b64_json) {
    return {
      dataUrl: `data:image/png;base64,${first.b64_json}`,
      revisedPrompt: first.revised_prompt,
    };
  }
  if (first?.url) {
    return { dataUrl: first.url, revisedPrompt: first.revised_prompt };
  }
  throw new Error('Image API response contained no image data');
}
