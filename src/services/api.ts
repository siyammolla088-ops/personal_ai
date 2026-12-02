import type {
  AppSettings,
  ArtifactItem,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  ProjectWorkspace,
  ProviderProfile,
  SandboxResult,
  ThinkingTier,
  ToolExecutionStep,
  WorkspaceMode,
} from '../types';
import { AUTH_LOST_EVENT, clearSession, getAccessToken, getSession } from './auth';

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function handleAuthFailure(status: number) {
  // 401/403 from the server's login check: drop the session and show the login screen
  if ((status === 401 || status === 403) && getSession()) {
    clearSession();
    window.dispatchEvent(new Event(AUTH_LOST_EVENT));
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...((init?.headers as Record<string, string>) || {}) },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    handleAuthFailure(res.status);
    throw new Error(data.error || `Request failed with HTTP ${res.status}`);
  }
  return data;
}

export interface BootstrapResponse {
  settings: AppSettings;
  projects: ProjectWorkspace[];
  chats: ChatSession[];
  artifacts: ArtifactItem[];
  geminiConfigured: boolean;
  serverStatus?: { gemini: boolean; tavily: boolean; serper: boolean; brave: boolean };
}

export interface LiveModelInfo {
  id: string;
  label: string;
  capabilities: Array<'text' | 'thinking' | 'tools' | 'search' | 'image' | 'video'>;
}

export const api = {
  liveModels: () => requestJson<{ models: Record<string, LiveModelInfo[]>; errors: Record<string, string> }>('/api/models/live'),

  bootstrap: () => requestJson<BootstrapResponse>('/api/bootstrap'),

  saveSettings: (settings: AppSettings) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  testProvider: (provider: ProviderProfile) =>
    requestJson<{ ok: boolean; message: string; latencyMs: number }>('/api/providers/test', {
      method: 'POST',
      body: JSON.stringify(provider),
    }),

  testSupabase: (payload: { url: string; anonKeyRef: string; schema: string }) =>
    requestJson<{ ok: boolean; message: string; tablesReady?: boolean }>('/api/supabase/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncSupabase: () =>
    requestJson<{ ok: boolean; message: string }>('/api/supabase/sync', { method: 'POST' }),

  createChat: (payload: Partial<ChatSession>) =>
    requestJson<{ chat: ChatSession }>('/api/chats', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChat: (chatId: string, patch: Partial<ChatSession>) =>
    requestJson<{ chat: ChatSession }>(`/api/chats/${encodeURIComponent(chatId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  generateTitle: (chatId: string) =>
    requestJson<{ chat: ChatSession | null }>(`/api/chats/${encodeURIComponent(chatId)}/title`, { method: 'POST' }),

  deleteChat: (chatId: string) =>
    requestJson<{ ok: boolean }>(`/api/chats/${encodeURIComponent(chatId)}`, {
      method: 'DELETE',
    }),

  sendMessage: async (
    chatId: string,
    payload: {
      prompt: string;
      attachments?: ChatAttachment[];
      providerId?: string;
      modelId?: string;
      mode?: WorkspaceMode;
      thinkingTier?: ThinkingTier;
      enabledTools?: string[];
      projectId?: string;
    }
  ): Promise<{
    chat: ChatSession;
    assistantMessage: ChatMessage;
    createdArtifacts: ArtifactItem[];
    error?: string;
  }> => {
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) handleAuthFailure(res.status);
    if (!res.ok && !data.chat) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  },

  saveProject: (project: Partial<ProjectWorkspace>) =>
    requestJson<{ project: ProjectWorkspace }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(project),
    }),

  deleteProject: (projectId: string) =>
    requestJson<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    }),

  saveArtifact: (artifact: Partial<ArtifactItem>) =>
    requestJson<{ artifact: ArtifactItem }>('/api/artifacts', {
      method: 'POST',
      body: JSON.stringify(artifact),
    }),

  deleteArtifact: (artifactId: string) =>
    requestJson<{ ok: boolean }>(`/api/artifacts/${encodeURIComponent(artifactId)}`, {
      method: 'DELETE',
    }),

  verifySandbox: (payload: { code: string; language: string; sampleInputJson?: string }) =>
    requestJson<SandboxResult>('/api/sandbox/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runTool: (toolName: string, args: Record<string, unknown>) =>
    requestJson<{ step: ToolExecutionStep }>('/api/tools/run', {
      method: 'POST',
      body: JSON.stringify({ toolName, args }),
    }),
};
