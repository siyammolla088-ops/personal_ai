import type { AppSettings, ArtifactItem, ChatSession, ProjectWorkspace, StoreState } from '../types';
import type { StorageAdapter } from './StorageAdapter';
import { createDefaultState } from './LocalJsonAdapter';

/**
 * Per-user storage in Supabase (PostgREST), created fresh for every request.
 *
 * SECURITY MODEL: the browser's own login token (JWT) is forwarded to Supabase, so the DATABASE decides
 * who may see which row (Row Level Security: user_id = auth.uid()). No service-role key is used for user
 * data, so even a bug in this server cannot read another user's chats.
 *
 * Each entity is stored as one JSON document (`data`) plus a few indexed columns, so adding fields to the
 * app never needs a database migration.
 */

export interface SupabaseUserStorageOptions {
  url: string;
  anonKey: string;
  token: string;
  userId: string;
}

const BOOTSTRAP_CHAT_LIMIT = 40;
const BOOTSTRAP_ARTIFACT_LIMIT = 100;

type Row<T> = { data: T };

export class SupabaseUserStorage implements StorageAdapter {
  readonly kind = 'supabase' as const;

  constructor(private readonly o: SupabaseUserStorageOptions) {}

  async init(): Promise<void> {}

  private async rest<T = unknown>(
    path: string,
    init: { method?: string; body?: unknown; prefer?: string } = {}
  ): Promise<T> {
    const res = await fetch(`${this.o.url}/rest/v1${path}`, {
      method: init.method ?? 'GET',
      headers: {
        apikey: this.o.anonKey,
        Authorization: `Bearer ${this.o.token}`,
        'Content-Type': 'application/json',
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      let msg = `Database error (HTTP ${res.status})`;
      try {
        const j = (await res.json()) as { message?: string; hint?: string };
        if (j.message) msg = `Database error: ${j.message}${j.hint ? ` (${j.hint})` : ''}`;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async list<T>(table: string, extra = ''): Promise<T[]> {
    const rows = await this.rest<Row<T>[]>(`/${table}?select=data&order=updated_at.desc${extra}`);
    return rows.map((r) => r.data);
  }

  private async upsertRow(table: string, row: Record<string, unknown>): Promise<void> {
    await this.rest(`/${table}?on_conflict=user_id,id`, {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { ...row, user_id: this.o.userId },
    });
  }

  private async del(table: string, column: string, value: string): Promise<void> {
    await this.rest(`/${table}?${column}=eq.${encodeURIComponent(value)}`, { method: 'DELETE', prefer: 'return=minimal' });
  }

  private defaultSettings(): AppSettings {
    return { ...createDefaultState().settings, storageBackend: 'supabase' };
  }

  private async loadSettings(): Promise<AppSettings> {
    const rows = await this.rest<Row<AppSettings>[]>('/personal_ai_settings?select=data&limit=1');
    if (rows.length > 0) return rows[0].data;
    const fresh = this.defaultSettings();
    await this.saveSettings(fresh);
    return fresh;
  }

  async getState(): Promise<StoreState> {
    const [settings, projects, chats, artifacts] = await Promise.all([
      this.loadSettings(),
      this.list<ProjectWorkspace>('personal_ai_projects', '&limit=100'),
      this.list<ChatSession>('personal_ai_chats', `&limit=${BOOTSTRAP_CHAT_LIMIT}`),
      this.list<ArtifactItem>('personal_ai_artifacts', `&limit=${BOOTSTRAP_ARTIFACT_LIMIT}`),
    ]);
    return { settings, projects, chats, artifacts };
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    await this.upsertRow('personal_ai_settings', { id: 'settings', data: settings, updated_at: new Date().toISOString() });
    return settings;
  }

  listChats(): Promise<ChatSession[]> {
    return this.list<ChatSession>('personal_ai_chats', '&limit=200');
  }

  async getChat(chatId: string): Promise<ChatSession | null> {
    const rows = await this.rest<Row<ChatSession>[]>(`/personal_ai_chats?select=data&id=eq.${encodeURIComponent(chatId)}&limit=1`);
    return rows[0]?.data ?? null;
  }

  async upsertChat(chat: ChatSession): Promise<ChatSession> {
    await this.upsertRow('personal_ai_chats', { id: chat.id, data: chat, updated_at: chat.updatedAt || new Date().toISOString() });
    return chat;
  }

  async deleteChat(chatId: string): Promise<void> {
    await this.del('personal_ai_artifacts', 'chat_id', chatId);
    await this.del('personal_ai_chats', 'id', chatId);
  }

  listProjects(): Promise<ProjectWorkspace[]> {
    return this.list<ProjectWorkspace>('personal_ai_projects', '&limit=100');
  }

  async upsertProject(project: ProjectWorkspace): Promise<ProjectWorkspace> {
    await this.upsertRow('personal_ai_projects', { id: project.id, data: project, updated_at: project.updatedAt || new Date().toISOString() });
    return project;
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.del('personal_ai_projects', 'id', projectId);
  }

  listArtifacts(): Promise<ArtifactItem[]> {
    return this.list<ArtifactItem>('personal_ai_artifacts', `&limit=${BOOTSTRAP_ARTIFACT_LIMIT}`);
  }

  async upsertArtifact(artifact: ArtifactItem): Promise<ArtifactItem> {
    await this.upsertRow('personal_ai_artifacts', {
      id: artifact.id,
      chat_id: artifact.chatId ?? null,
      data: artifact,
      updated_at: artifact.updatedAt || new Date().toISOString(),
    });
    return artifact;
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    await this.del('personal_ai_artifacts', 'id', artifactId);
  }

  /** Read-only check. If the SQL function is missing (schema not re-run yet) this fails open. */
  async checkQuota(): Promise<{ allowed: boolean; used: number; limit: number }> {
    try {
      return await this.rest<{ allowed: boolean; used: number; limit: number }>('/rpc/personal_ai_check_quota', { method: 'POST', body: {} });
    } catch {
      return { allowed: true, used: 0, limit: 0 };
    }
  }

  async consumeQuota(): Promise<{ allowed: boolean; used: number; limit: number }> {
    const r = await this.rest<{ allowed: boolean; used: number; limit: number }>('/rpc/personal_ai_consume_quota', {
      method: 'POST',
      body: {},
    });
    return r;
  }
}
