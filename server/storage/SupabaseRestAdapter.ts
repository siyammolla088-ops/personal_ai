import type { ArtifactItem, ChatSession, ProjectWorkspace } from '../types';

export interface SupabaseConnectionConfig {
  url: string;
  key: string;
  schema?: string;
}

/**
 * Secrets referenced as "env:NAME" may ONLY read these environment variables (or any PERSONAL_AI_* variable
 * you define yourself). This stops a settings value like "env:SUPABASE_SERVICE_ROLE_KEY" from being
 * sent to a third-party URL, and keeps server-only secrets (service-role key, Gemini key) out of reach.
 */
const ALLOWED_ENV_REFS = new Set([
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'CUSTOM_AI_API_KEY',
  'TAVILY_API_KEY',
  'SERPER_API_KEY',
  'BRAVE_SEARCH_API_KEY',
  'SUPABASE_ANON_KEY',
]);

export function isAllowedEnvRef(envName: string): boolean {
  return ALLOWED_ENV_REFS.has(envName) || /^PERSONAL_AI_[A-Z0-9_]+$/.test(envName);
}

let envRefsEnabled = true;
/** Multi-user (public) mode turns this OFF: users must never read the owner's server environment through Settings. */
export function setEnvRefsEnabled(enabled: boolean) {
  envRefsEnabled = enabled;
}

export function resolveSecretRef(ref?: string): string {
  if (!ref) return '';
  if (ref.startsWith('env:')) {
    if (!envRefsEnabled) return '';
    const envName = ref.slice(4).trim();
    if (!isAllowedEnvRef(envName)) {
      throw new Error(
        `Environment variable "${envName}" is not allowed in "env:" references. Allowed: ${[...ALLOWED_ENV_REFS].join(', ')}, or any PERSONAL_AI_* variable.`
      );
    }
    return process.env[envName] || '';
  }
  return ref;
}

function sameHost(a?: string, b?: string): boolean {
  try {
    return new URL(a || '').host === new URL(b || '').host;
  } catch {
    return false;
  }
}

/**
 * Server-side Supabase key for database sync. The service-role key (bypasses RLS, never sent to browsers)
 * is only attached when the target URL is the SUPABASE_URL configured on the server, so it can never be
 * posted to some other host through the settings screen.
 */
export function resolveSupabaseServerKey(configKey: string | undefined, targetUrl: string): string {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY && sameHost(targetUrl, process.env.SUPABASE_URL)) {
    return process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
  return resolveSecretRef(configKey) || process.env.SUPABASE_ANON_KEY || '';
}

export async function testSupabaseConnection(config: SupabaseConnectionConfig): Promise<{
  ok: boolean;
  message: string;
  tablesReady?: boolean;
}> {
  const baseUrl = config.url.replace(/\/+$/, '');
  if (!baseUrl.startsWith('https://')) {
    return { ok: false, message: 'Supabase URL must start with https://' };
  }
  const apiKey = resolveSupabaseServerKey(config.key, baseUrl);
  if (!apiKey) {
    return {
      ok: false,
      message: 'Supabase key is missing. Set SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY in server Secrets or enter env:VAR_NAME.',
    };
  }

  try {
    const res = await fetch(`${baseUrl}/rest/v1/personal_ai_chats?select=id&limit=1`, {
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
    });
    if (res.ok) {
      return {
        ok: true,
        tablesReady: true,
        message: 'Connected to Supabase and verified personal_ai_chats table.',
      };
    }
    const text = await res.text();
    if (res.status === 404 || text.includes('relation') || text.includes('does not exist')) {
      return {
        ok: true,
        tablesReady: false,
        message: 'Supabase reachable, but personal_ai_* tables are not created yet. Run supabase/schema.sql in your SQL Editor.',
      };
    }
    return { ok: false, message: `Supabase responded with ${res.status}: ${text.slice(0, 200)}` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Failed to reach Supabase' };
  }
}

export async function pushStateToSupabase(
  config: SupabaseConnectionConfig,
  payload: {
    projects: ProjectWorkspace[];
    chats: ChatSession[];
    artifacts: ArtifactItem[];
  }
): Promise<{ ok: boolean; message: string }> {
  const baseUrl = config.url.replace(/\/+$/, '');
  const apiKey = resolveSupabaseServerKey(config.key, baseUrl);
  if (!baseUrl || !apiKey) {
    return { ok: false, message: 'Missing Supabase URL or API key.' };
  }

  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates',
  };

  try {
    if (payload.projects.length > 0) {
      const pRes = await fetch(`${baseUrl}/rest/v1/personal_ai_projects`, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          payload.projects.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            system_instructions: p.systemInstructions,
            knowledge_notes: p.knowledgeNotes,
            default_model_id: p.defaultModelId,
            created_at: p.createdAt,
            updated_at: p.updatedAt,
          }))
        ),
      });
      if (!pRes.ok) {
        return { ok: false, message: `Projects sync failed (${pRes.status}): ${await pRes.text()}` };
      }
    }

    if (payload.chats.length > 0) {
      const cRes = await fetch(`${baseUrl}/rest/v1/personal_ai_chats`, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          payload.chats.map((c) => ({
            id: c.id,
            title: c.title,
            project_id: c.projectId || null,
            pinned: c.pinned,
            provider_id: c.providerId,
            model_id: c.modelId,
            mode: c.mode,
            thinking_tier: c.thinkingTier,
            enabled_tools: c.enabledTools,
            messages: c.messages,
            last_interaction_id: c.lastInteractionId || null,
            created_at: c.createdAt,
            updated_at: c.updatedAt,
          }))
        ),
      });
      if (!cRes.ok) {
        return { ok: false, message: `Chats sync failed (${cRes.status}): ${await cRes.text()}` };
      }
    }

    if (payload.artifacts.length > 0) {
      const aRes = await fetch(`${baseUrl}/rest/v1/personal_ai_artifacts`, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          payload.artifacts.map((a) => ({
            id: a.id,
            chat_id: a.chatId,
            message_id: a.messageId || null,
            title: a.title,
            kind: a.kind,
            language: a.language || null,
            content: a.content,
            verified: Boolean(a.verified),
            verification_note: a.verificationNote || null,
            created_at: a.createdAt,
            updated_at: a.updatedAt,
          }))
        ),
      });
      if (!aRes.ok) {
        return { ok: false, message: `Artifacts sync failed (${aRes.status}): ${await aRes.text()}` };
      }
    }

    return {
      ok: true,
      message: `Synced ${payload.projects.length} projects, ${payload.chats.length} chats, and ${payload.artifacts.length} artifacts to Supabase.`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Supabase sync failed' };
  }
}
