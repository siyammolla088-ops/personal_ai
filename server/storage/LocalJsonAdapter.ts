import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AppSettings,
  ArtifactItem,
  ChatSession,
  ProjectWorkspace,
  StoreState,
} from '../types';
import type { StorageAdapter } from './StorageAdapter';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'personal-ai-store.json');

export function createDefaultState(): StoreState {
  const now = new Date().toISOString();
  const sampleArtifactId = 'art_personal_ai_arch';
  const sampleChatId = 'chat_welcome_closeai';

  return {
    settings: {
      storageBackend: 'local',
      supabase: {
        url: process.env.SUPABASE_URL || '',
        anonKeyRef: process.env.SUPABASE_ANON_KEY ? 'env:SUPABASE_ANON_KEY' : '',
        schema: 'public',
        autoSync: false,
      },
      searchBackend: {
        engine: 'gemini-grounding',
        apiKeyRef: '',
      },
      guardrails: {
        strictVerification: true,
        selfCorrectionWarnings: true,
        languagePreference: 'auto',
        customSystemPrompt:
          'You are Personal AI, an authoritative principal software architect and research engineer. Think deeply before answering. Never hallucinate APIs, files, or test results. If the user suggests a flawed architecture, buggy logic, or wrong direction, politely stop, explain why it will fail, and guide them to the sound solution. For code requests, verify JavaScript/TypeScript with the code_sandbox tool using realistic sample data when possible; if a workload needs a GPU, Python runtime, or external infrastructure not available in the sandbox, explicitly state that you performed static syntax/logic analysis and describe what remains unverified.',
      },
      enabledBuiltinTools: ['web_search', 'code_sandbox', 'calculator', 'weather', 'url_reader'],
      providers: [
        {
          id: 'gemini',
          name: 'Google Gemini (Primary)',
          kind: 'gemini',
          enabled: true,
          defaultModel: 'gemini-4-hydrogen',
          notes: 'Server-managed via GEMINI_API_KEY environment secret. Supports native thinking levels, Search grounding, function calling, image & video.',
          models: [
            {
              id: 'gemini-4-hydrogen',
              label: 'Gemini 4 Hydrogen',
              capabilities: ['text', 'thinking', 'tools', 'search'],
              tierNote: 'Default · Fast & Deep Reasoning',
            },
            {
              id: 'gemini-4-neon',
              label: 'Gemini 4 Neon',
              capabilities: ['text', 'thinking', 'tools', 'search'],
              tierNote: 'Complex Coding & STEM · Paid Key',
            },
            {
              id: 'gemini-4-carbon',
              label: 'Gemini 4 Carbon',
              capabilities: ['text', 'thinking', 'tools', 'search'],
              tierNote: 'Deep Architecture & Security · Paid Key',
            },
            {
              id: 'gemini-3.1-flash-lite',
              label: 'Gemini 3.1 Flash Lite',
              capabilities: ['text', 'tools'],
              tierNote: 'Ultra-low Latency',
            },
            {
              id: 'gemini-3.1-flash-lite-image',
              label: 'Gemini Flash Image',
              capabilities: ['image'],
              tierNote: 'Image Generation & Editing · Paid Key',
            },
            {
              id: 'gemini-omni-1.2-flash',
              label: 'Gemini Omni Flash (Video)',
              capabilities: ['video'],
              tierNote: 'Video Studio · Paid Key',
            },
          ],
        },
        {
          id: 'openai',
          name: 'OpenAI / Compatible API',
          kind: 'openai-compatible',
          enabled: Boolean(process.env.OPENAI_API_KEY),
          baseUrl: 'https://api.openai.com/v1',
          authSecretRef: 'env:OPENAI_API_KEY',
          defaultModel: 'gpt-4.1',
          notes: 'Supports OpenAI, DeepSeek, Groq, Together, OpenRouter, or any /v1/chat/completions endpoint.',
          models: [
            { id: 'gpt-4.1', label: 'GPT-4.1', capabilities: ['text', 'tools'] },
            { id: 'gpt-4o', label: 'GPT-4o', capabilities: ['text', 'tools'] },
            { id: 'o3-mini', label: 'o3-mini', capabilities: ['text', 'thinking'] },
            { id: 'dall-e-3', label: 'DALL-E 3', capabilities: ['image'] },
          ],
        },
        {
          id: 'anthropic',
          name: 'Anthropic Claude API',
          kind: 'anthropic',
          enabled: Boolean(process.env.ANTHROPIC_API_KEY),
          baseUrl: 'https://api.anthropic.com/v1',
          authSecretRef: 'env:ANTHROPIC_API_KEY',
          defaultModel: 'claude-sonnet-4-20250514',
          notes: 'Messages API adapter for Claude Sonnet / Opus models.',
          models: [
            { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', capabilities: ['text', 'thinking'] },
            { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', capabilities: ['text', 'thinking'] },
          ],
        },
        {
          id: 'self-hosted',
          name: 'Self-Hosted Cloud / GPU Server',
          kind: 'openai-compatible',
          enabled: false,
          baseUrl: 'https://your-ai-server.example.com/v1',
          authSecretRef: 'env:CUSTOM_AI_API_KEY',
          defaultModel: 'llama-3.3-70b-instruct',
          allowLocalhost: true,
          notes: 'Connect Ollama, vLLM, TGI, or your own Python FastAPI / AWS GPU server.',
          models: [
            { id: 'llama-3.3-70b-instruct', label: 'Llama 3.3 70B (Custom)', capabilities: ['text', 'tools'] },
            { id: 'qwen-2.5-coder-32b', label: 'Qwen 2.5 Coder 32B', capabilities: ['text', 'tools'] },
          ],
        },
      ],
      customTools: [],
    },
    projects: [
      {
        id: 'proj_core_platform',
        name: 'Personal AI Core Platform',
        description: 'Modular full-stack AI studio with provider routing, sandbox verification, and Supabase sync.',
        systemInstructions:
          'Focus on clean TypeScript modularity, strict error handling, and verifiable outputs.',
        knowledgeNotes:
          'Database adapter: server/storage/StorageAdapter.ts. Provider router: server/providers/router.ts. Tool registry: server/tools/registry.ts.',
        defaultModelId: 'gemini-4-hydrogen',
        createdAt: now,
        updatedAt: now,
      },
    ],
    chats: [
      {
        id: sampleChatId,
        title: 'Personal AI Architecture & Sandbox Check',
        projectId: 'proj_core_platform',
        pinned: true,
        providerId: 'gemini',
        modelId: 'gemini-4-hydrogen',
        mode: 'code',
        thinkingTier: 'high',
        enabledTools: ['web_search', 'code_sandbox', 'calculator', 'weather', 'url_reader'],
        createdAt: now,
        updatedAt: now,
        messages: [
          {
            id: 'msg_welcome_user',
            role: 'user',
            content: 'Show me how Personal AI verifies code in the sandbox and routes across providers.',
            createdAt: now,
            mode: 'code',
            thinkingTier: 'high',
          },
          {
            id: 'msg_welcome_assistant',
            role: 'assistant',
            modelId: 'gemini-4-hydrogen',
            providerId: 'gemini',
            mode: 'code',
            thinkingTier: 'high',
            thinkingSummary:
              'Checked modular provider router and verified sample routing helper inside the isolated Node VM sandbox before composing the explanation.',
            toolSteps: [
              {
                id: 'step_demo_sandbox',
                toolName: 'code_sandbox',
                status: 'completed',
                args: {
                  language: 'javascript',
                  sampleInput: '{"provider":"gemini","thinkingTier":"xhigh"}',
                },
                outputSummary: 'Sandbox executed cleanly in 3ms with return value {"route":"gemini-4-hydrogen","thinking":"XHIGH"}.',
                durationMs: 3,
                verificationTag: 'sandbox-verified',
              },
            ],
            artifactIds: [sampleArtifactId],
            content:
              'Personal AI routes every prompt through a unified backend orchestration layer (`server/providers/router.ts` & `server/agent/runner.ts`).\n\n### Verified Capabilities Ready\n- **Multi-Provider Switching**: Switch between Google Gemini (`gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`), OpenAI-compatible endpoints, Anthropic, or your own self-hosted GPU cloud server from the header or **Settings Dashboard**.\n- **Prompt Box Controls**: Choose **Mode** (`Chat`, `Agent`, `Code & Verify`, `Image`, `Video`, `Canvas`), **Thinking Level** (`Minimal` to `Max`), and **Tools** (`Web Search`, `Code Sandbox`, `Calculator`, `Weather`, `URL Reader`, or your own webhooks) directly below the composer.\n- **Honest Verification**: Code verified in the Node VM sandbox reports exact execution output; heavy GPU or external Python workloads clearly state when only static checks ran.\n\nOpen the **Architecture Artifact** on the right or switch to **Code Studio** / **Settings** to customize providers, Supabase sync, and custom webhook tools.',
            createdAt: now,
          },
        ],
      },
    ],
    artifacts: [
      {
        id: sampleArtifactId,
        chatId: sampleChatId,
        messageId: 'msg_welcome_assistant',
        title: 'provider-route-check.js',
        kind: 'code',
        language: 'javascript',
        verified: true,
        verificationNote: 'Executed in Node VM sandbox with sample payload',
        content: `function selectProviderRoute(input) {
  const tierMap = {
    minimal: 'MINIMAL',
    low: 'LOW',
    medium: 'MEDIUM',
    high: 'HIGH',
    xhigh: 'XHIGH',
  };
  return {
    route: input.provider === 'gemini' ? 'gemini-4-hydrogen' : input.provider,
    thinking: tierMap[input.thinkingTier] || 'HIGH',
    verified: true,
  };
}

// Executed with sample input:
selectProviderRoute({ provider: 'gemini', thinkingTier: 'xhigh' });`,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

export class LocalJsonAdapter implements StorageAdapter {
  readonly kind = 'local' as const;
  private state: StoreState | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      const defaults = createDefaultState();
      this.state = {
        settings: {
          ...defaults.settings,
          ...parsed.settings,
          supabase: { ...defaults.settings.supabase, ...parsed.settings?.supabase },
          searchBackend: { ...defaults.settings.searchBackend, ...parsed.settings?.searchBackend },
          guardrails: { ...defaults.settings.guardrails, ...parsed.settings?.guardrails },
          providers:
            parsed.settings?.providers?.length ? parsed.settings.providers : defaults.settings.providers,
          customTools: parsed.settings?.customTools ?? [],
        },
        projects: parsed.projects ?? defaults.projects,
        chats: parsed.chats ?? defaults.chats,
        artifacts: parsed.artifacts ?? defaults.artifacts,
      };
    } catch {
      this.state = createDefaultState();
      await this.persist();
    }
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.stringify(this.state, null, 2);
    this.writeQueue = this.writeQueue.then(() => fs.writeFile(STORE_PATH, snapshot, 'utf8'));
    await this.writeQueue;
  }

  private ensureState(): StoreState {
    if (!this.state) {
      this.state = createDefaultState();
    }
    return this.state;
  }

  async getState(): Promise<StoreState> {
    return structuredClone(this.ensureState());
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    const state = this.ensureState();
    state.settings = structuredClone(settings);
    await this.persist();
    return structuredClone(state.settings);
  }

  async listChats(): Promise<ChatSession[]> {
    const state = this.ensureState();
    return structuredClone(
      [...state.chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }

  async getChat(chatId: string): Promise<ChatSession | null> {
    const found = this.ensureState().chats.find((c) => c.id === chatId);
    return found ? structuredClone(found) : null;
  }

  async upsertChat(chat: ChatSession): Promise<ChatSession> {
    const state = this.ensureState();
    const idx = state.chats.findIndex((c) => c.id === chat.id);
    if (idx >= 0) {
      state.chats[idx] = structuredClone(chat);
    } else {
      state.chats.unshift(structuredClone(chat));
    }
    await this.persist();
    return structuredClone(chat);
  }

  async deleteChat(chatId: string): Promise<void> {
    const state = this.ensureState();
    state.chats = state.chats.filter((c) => c.id !== chatId);
    state.artifacts = state.artifacts.filter((a) => a.chatId !== chatId);
    await this.persist();
  }

  async listProjects(): Promise<ProjectWorkspace[]> {
    return structuredClone(this.ensureState().projects);
  }

  async upsertProject(project: ProjectWorkspace): Promise<ProjectWorkspace> {
    const state = this.ensureState();
    const idx = state.projects.findIndex((p) => p.id === project.id);
    if (idx >= 0) {
      state.projects[idx] = structuredClone(project);
    } else {
      state.projects.unshift(structuredClone(project));
    }
    await this.persist();
    return structuredClone(project);
  }

  async deleteProject(projectId: string): Promise<void> {
    const state = this.ensureState();
    state.projects = state.projects.filter((p) => p.id !== projectId);
    await this.persist();
  }

  async listArtifacts(): Promise<ArtifactItem[]> {
    return structuredClone(
      [...this.ensureState().artifacts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }

  async upsertArtifact(artifact: ArtifactItem): Promise<ArtifactItem> {
    const state = this.ensureState();
    const idx = state.artifacts.findIndex((a) => a.id === artifact.id);
    if (idx >= 0) {
      state.artifacts[idx] = structuredClone(artifact);
    } else {
      state.artifacts.unshift(structuredClone(artifact));
    }
    await this.persist();
    return structuredClone(artifact);
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    const state = this.ensureState();
    state.artifacts = state.artifacts.filter((a) => a.id !== artifactId);
    await this.persist();
  }
}
