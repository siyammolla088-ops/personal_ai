export type ProviderKind = 'gemini' | 'openai-compatible' | 'anthropic' | 'custom-http';
export type ThinkingTier = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
export type WorkspaceMode = 'chat' | 'agent' | 'code' | 'image' | 'video' | 'canvas';
export type StorageBackend = 'local' | 'supabase';

export interface ProviderProfile {
  id: string;
  name: string;
  kind: ProviderKind;
  enabled: boolean;
  baseUrl?: string;
  authSecretRef?: string;
  authHeaderName?: string;
  defaultModel: string;
  models: Array<{
    id: string;
    label: string;
    capabilities: Array<'text' | 'thinking' | 'tools' | 'search' | 'image' | 'video'>;
    tierNote?: string;
  }>;
  allowLocalhost?: boolean;
  notes?: string;
}

export interface CustomWebhookTool {
  id: string;
  name: string;
  description: string;
  endpointUrl: string;
  method: 'POST' | 'GET';
  headersJson?: string;
  parametersSchemaJson: string;
  enabled: boolean;
}

export interface ToolExecutionStep {
  id: string;
  toolName: string;
  status: 'running' | 'completed' | 'error';
  args: Record<string, unknown>;
  outputSummary: string;
  rawOutput?: unknown;
  durationMs: number;
  verificationTag?: 'sandbox-verified' | 'static-check' | 'live-web' | 'deterministic' | 'custom-webhook';
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ArtifactItem {
  id: string;
  chatId: string;
  messageId?: string;
  title: string;
  kind: 'code' | 'html' | 'markdown' | 'svg' | 'json' | 'doc';
  language?: string;
  content: string;
  verified?: boolean;
  verificationNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64?: string;
  textPreview?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  modelId?: string;
  providerId?: string;
  mode?: WorkspaceMode;
  thinkingTier?: ThinkingTier;
  thinkingSummary?: string;
  toolSteps?: ToolExecutionStep[];
  groundingSources?: GroundingSource[];
  attachments?: ChatAttachment[];
  mediaOutputs?: Array<{
    type: 'image' | 'video' | 'audio';
    dataUrl: string;
    mimeType: string;
    caption?: string;
  }>;
  artifactIds?: string[];
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  projectId?: string;
  pinned: boolean;
  providerId: string;
  modelId: string;
  mode: WorkspaceMode;
  thinkingTier: ThinkingTier;
  enabledTools: string[];
  messages: ChatMessage[];
  lastInteractionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWorkspace {
  id: string;
  name: string;
  description: string;
  systemInstructions: string;
  knowledgeNotes: string;
  defaultModelId: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  storageBackend: StorageBackend;
  supabase: {
    url: string;
    anonKeyRef: string;
    schema: string;
    autoSync: boolean;
  };
  searchBackend: {
    engine: 'gemini-grounding' | 'tavily' | 'serper' | 'brave' | 'duckduckgo';
    apiKeyRef?: string;
  };
  guardrails: {
    strictVerification: boolean;
    selfCorrectionWarnings: boolean;
    languagePreference: 'auto' | 'bn' | 'en';
    customSystemPrompt: string;
  };
  enabledBuiltinTools: string[];
  providers: ProviderProfile[];
  customTools: CustomWebhookTool[];
}

export interface SandboxResult {
  ok: boolean;
  language: string;
  verifiedLevel: 'runtime-executed' | 'syntax-only' | 'unsupported';
  stdout: string[];
  returnValue?: string;
  error?: string;
  durationMs: number;
  hardwareNote: string;
}

export type ActiveNav = 'chats' | 'projects' | 'code' | 'artifacts' | 'workflows' | 'settings';
