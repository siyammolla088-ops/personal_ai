import type { AppSettings, ProviderProfile, ThinkingTier, WorkspaceMode } from '../types';
import { resolveSecretRef } from '../storage/SupabaseRestAdapter';
import { safeFetch, validatePublicHttpUrl } from '../tools/urlReader';
import { mapThinkingLevel } from './geminiClient';

export function resolveActiveProvider(
  settings: AppSettings,
  providerId?: string,
  modelId?: string
): { provider: ProviderProfile; modelId: string } {
  const byId = providerId ? settings.providers.find((p) => p.id === providerId) : undefined;
  const fallback = settings.providers.find((p) => p.enabled) ?? settings.providers[0];
  const provider = byId ?? fallback;

  if (!provider) {
    throw new Error('No AI providers configured');
  }

  const resolvedModel = modelId?.trim() || provider.defaultModel;
  return { provider, modelId: resolvedModel };
}

export function buildSystemInstruction(params: {
  settings: AppSettings;
  mode: WorkspaceMode;
  thinkingTier: ThinkingTier;
  projectInstructions?: string;
  projectKnowledge?: string;
}): string {
  const parts: string[] = [params.settings.guardrails.customSystemPrompt];

  if (params.settings.guardrails.strictVerification) {
    parts.push(
      'VERIFICATION RULE: Distinguish strictly between runtime-verified results (via code_sandbox or tools) and static inspection. Never claim a script was executed if it was only statically reviewed, and explicitly inform the user when a task requires GPU/CUDA or external databases not attached to this sandbox.'
    );
  }

  if (params.settings.guardrails.selfCorrectionWarnings) {
    parts.push(
      'ENGINEERING GUARDRAIL: If the user proposes an insecure, buggy, or architecturally unsound approach, do not blindly agree. Warn the user respectfully, explain the exact failure mode, and propose the reliable fix.'
    );
  }

  if (params.settings.guardrails.languagePreference === 'bn') {
    parts.push('LANGUAGE: Respond primarily in clear Bengali (with English technical terms where appropriate).');
  } else if (params.settings.guardrails.languagePreference === 'en') {
    parts.push('LANGUAGE: Respond in clear technical English.');
  } else {
    parts.push('LANGUAGE: Match the user language automatically (Bengali, English, or mixed).');
  }

  if (params.mode === 'code') {
    parts.push(
      'MODE (CODE & VERIFY): Write clean, modular, production-grade code. Whenever writing JavaScript/TypeScript logic, call the `code_sandbox` tool with realistic sample input to verify it works without syntax or runtime errors before finalizing your answer.'
    );
  } else if (params.mode === 'agent') {
    parts.push(
      'MODE (AGENTIC WORKFLOW): Break complex tasks into clear steps, invoke web_search / url_reader / calculator / weather / code_sandbox / custom tools as needed, and synthesize verified findings.'
    );
  } else if (params.mode === 'canvas') {
    parts.push(
      'MODE (CANVAS / ARTIFACTS): When producing substantial code, interactive HTML/CSS previews, SVG diagrams, or structured documentation, wrap the primary artifact in a clean fenced code block with a descriptive title comment on line 1 (e.g. `// artifact: Dashboard.html` or `# artifact: Architecture.md`) so the Artifact Canvas can render it cleanly.'
    );
  }

  if (params.thinkingTier === 'xhigh' || params.thinkingTier === 'high') {
    parts.push('REASONING DEPTH: Apply deep multi-step analysis, check edge cases, and verify assumptions carefully.');
  }

  if (params.projectInstructions?.trim()) {
    parts.push(`PROJECT INSTRUCTIONS:\n${params.projectInstructions.trim()}`);
  }
  if (params.projectKnowledge?.trim()) {
    parts.push(`PROJECT KNOWLEDGE CONTEXT:\n${params.projectKnowledge.trim()}`);
  }

  return parts.join('\n\n');
}

export async function testProviderConnection(provider: ProviderProfile): Promise<{
  ok: boolean;
  message: string;
  latencyMs: number;
}> {
  const started = Date.now();
  try {
    if (provider.kind === 'gemini') {
      const hasKey = Boolean(process.env.GEMINI_API_KEY);
      return {
        ok: hasKey,
        latencyMs: Date.now() - started,
        message: hasKey
          ? 'Gemini server environment is ready (GEMINI_API_KEY configured).'
          : 'GEMINI_API_KEY is not set in server Secrets.',
      };
    }

    const baseUrl = (provider.baseUrl || '').replace(/\/+$/, '');
    if (!baseUrl) {
      return { ok: false, latencyMs: Date.now() - started, message: 'Base URL is empty.' };
    }
    validatePublicHttpUrl(baseUrl, Boolean(provider.allowLocalhost));
    const token = resolveSecretRef(provider.authSecretRef);

    const headers: Record<string, string> = {};
    if (token) {
      const headerName = provider.authHeaderName?.trim() || 'Authorization';
      headers[headerName] = headerName.toLowerCase() === 'authorization' ? `Bearer ${token}` : token;
    }

    const probeUrl = provider.kind === 'anthropic' ? `${baseUrl}/models` : `${baseUrl}/models`;
    const res = await safeFetch(probeUrl, {
      headers,
      timeoutMs: 8000,
      maxBytes: 100_000,
      allowLocalhost: Boolean(provider.allowLocalhost),
    });
    if (res.ok) {
      return {
        ok: true,
        latencyMs: Date.now() - started,
        message: `Connected to ${baseUrl} (HTTP ${res.status}).`,
      };
    }
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: `Endpoint reachable but returned HTTP ${res.status}. Verify credentials or route.`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export function sanitizeProviderForClient(provider: ProviderProfile): ProviderProfile {
  const ref = provider.authSecretRef || '';
  const masked =
    !ref || ref.startsWith('env:')
      ? ref
      : `••••${ref.slice(-4)}`;
  return { ...provider, authSecretRef: masked };
}

export { mapThinkingLevel };
