import type {
  AppSettings,
  ArtifactItem,
  ChatSession,
  ProjectWorkspace,
  StoreState,
} from '../types';

export interface StorageAdapter {
  readonly kind: 'local' | 'supabase';
  init(): Promise<void>;
  getState(): Promise<StoreState>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;
  listChats(): Promise<ChatSession[]>;
  getChat(chatId: string): Promise<ChatSession | null>;
  upsertChat(chat: ChatSession): Promise<ChatSession>;
  deleteChat(chatId: string): Promise<void>;
  listProjects(): Promise<ProjectWorkspace[]>;
  upsertProject(project: ProjectWorkspace): Promise<ProjectWorkspace>;
  deleteProject(projectId: string): Promise<void>;
  listArtifacts(): Promise<ArtifactItem[]>;
  upsertArtifact(artifact: ArtifactItem): Promise<ArtifactItem>;
  deleteArtifact(artifactId: string): Promise<void>;
  /** Daily usage quota (multi-user mode). Absent = unlimited (local mode). */
  /** Is the user still under today's limit? (does NOT count anything) */
  checkQuota?(): Promise<{ allowed: boolean; used: number; limit: number }>;
  /** Count one successful answer against today's limit. */
  consumeQuota?(): Promise<{ allowed: boolean; used: number; limit: number }>;
}
