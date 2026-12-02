import express from 'express';
import type {
  AppSettings,
  ArtifactItem,
  ChatAttachment,
  ChatMessage,
  ChatSession,
  ProjectWorkspace,
  ProviderProfile,
  ThinkingTier,
  WorkspaceMode,
} from './types';
import { pushStateToSupabase, setEnvRefsEnabled, storageForRequest, testSupabaseConnection } from './storage/index';
import type { StorageAdapter } from './storage/StorageAdapter';
import { sanitizeProviderForClient, testProviderConnection } from './providers/router';
import { verifyAndRunCode } from './tools/codeSandbox';
import { executeRegisteredTool } from './tools/registry';
import { runChatTurn } from './agent/runner';
import { createAuthMiddleware, publicAuthConfig, resolveAuthConfig } from './auth';
import { createRateLimiter, securityHeaders } from './security';
import { generateChatTitle } from './providers/geminiClient';
import { listLiveModels } from './providers/liveModels';
import { searchKeyStatus } from './tools/webSearch';

function sanitizeSettingsForClient(settings: AppSettings): AppSettings {
  return {
    ...settings,
    providers: settings.providers.map(sanitizeProviderForClient),
    supabase: {
      ...settings.supabase,
      anonKeyRef:
        settings.supabase.anonKeyRef && !settings.supabase.anonKeyRef.startsWith('env:')
          ? `••••${settings.supabase.anonKeyRef.slice(-4)}`
          : settings.supabase.anonKeyRef,
    },
    searchBackend: {
      ...settings.searchBackend,
      apiKeyRef:
        settings.searchBackend.apiKeyRef && !settings.searchBackend.apiKeyRef.startsWith('env:')
          ? `••••${settings.searchBackend.apiKeyRef.slice(-4)}`
          : settings.searchBackend.apiKeyRef,
    },
  };
}

function mergeMaskedSecrets(incoming: AppSettings, existing: AppSettings): AppSettings {
  const mergedProviders = incoming.providers.map((p) => {
    const prev = existing.providers.find((ep) => ep.id === p.id);
    if (p.authSecretRef?.startsWith('••••') && prev?.authSecretRef) {
      return { ...p, authSecretRef: prev.authSecretRef };
    }
    return p;
  });

  const supabaseKey =
    incoming.supabase.anonKeyRef?.startsWith('••••') && existing.supabase.anonKeyRef
      ? existing.supabase.anonKeyRef
      : incoming.supabase.anonKeyRef;

  const searchKey =
    incoming.searchBackend.apiKeyRef?.startsWith('••••') && existing.searchBackend.apiKeyRef
      ? existing.searchBackend.apiKeyRef
      : incoming.searchBackend.apiKeyRef;

  return {
    ...incoming,
    providers: mergedProviders,
    supabase: { ...incoming.supabase, anonKeyRef: supabaseKey },
    searchBackend: { ...incoming.searchBackend, apiKeyRef: searchKey },
  };
}

/** Public mode: a user's settings may never point at server secrets or local/internal addresses. */
function hardenSettingsForMultiUser(settings: AppSettings): AppSettings {
  const noEnv = (v?: string) => (v && v.startsWith('env:') ? '' : v);
  return {
    ...settings,
    providers: settings.providers.map((p) => ({ ...p, allowLocalhost: false, authSecretRef: noEnv(p.authSecretRef) })),
    supabase: { ...settings.supabase, anonKeyRef: noEnv(settings.supabase.anonKeyRef) ?? '' },
    searchBackend: { ...settings.searchBackend, apiKeyRef: noEnv(settings.searchBackend.apiKeyRef) ?? '' },
  };
}

const MEDIA_LIMIT_CHARS = 3_500_000; // Vercel responses are capped at ~4.5 MB

/** Drop generated media that is too big to return/store; keeps the text and says so. */
function limitMediaSize(msg: ChatMessage): ChatMessage {
  const total = (msg.mediaOutputs ?? []).reduce((n, m) => n + (m.dataUrl?.length ?? 0), 0);
  if (total <= MEDIA_LIMIT_CHARS) return msg;
  return {
    ...msg,
    mediaOutputs: [],
    content: `${msg.content}\n\n(Generated media was ${(total / 1e6).toFixed(1)} MB, too large to send/store on this hosting, so it was not saved. Try a smaller/shorter output.)`,
  };
}

/** Keep /api/bootstrap under the hosting response cap by stripping old media payloads first. */
function shrinkForResponse(chats: ChatSession[]): ChatSession[] {
  const out = chats.map((c) => ({ ...c }));
  let size = JSON.stringify(out).length;
  for (let i = out.length - 1; i >= 0 && size > 3_800_000; i--) {
    if (out[i].messages.some((m) => m.mediaOutputs?.length)) {
      out[i].messages = out[i].messages.map((m) =>
        m.mediaOutputs?.length ? { ...m, mediaOutputs: m.mediaOutputs.map((o) => ({ ...o, dataUrl: '' })) } : m
      );
      size = JSON.stringify(out).length;
    }
  }
  return out;
}

export function createApp() {
  const isProd = process.env.NODE_ENV === 'production';
  // Production: listen on all interfaces (required by hosts like Render/Railway). Dev/local: loopback only.
  const host = process.env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1');
  const authConfig = resolveAuthConfig(process.env, isProd, host); // throws with a clear message if unsafe

  const app = express();
  app.disable('x-powered-by');
  if (isProd || process.env.VERCEL) app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(express.json({ limit: '15mb' }));

  // Public: health + login configuration. Everything else under /api needs a valid login (when enabled).
  app.get('/api/auth/config', (_req, res) => res.json(publicAuthConfig(authConfig)));
  app.use('/api', createAuthMiddleware(authConfig));
  setEnvRefsEnabled(!authConfig.required); // public mode: users can never read the server's environment through Settings

  // Attach this request's storage (the user's own Supabase rows, or the local JSON file in dev)
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/auth/config') return next();
    try {
      (req as unknown as { storage: StorageAdapter }).storage = await storageForRequest(authConfig, req);
      next();
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Storage unavailable' });
    }
  });

  // Cost / abuse protection for the expensive endpoints
  app.use('/api/chats/:id/send', createRateLimiter({ windowMs: 60_000, max: 30 }));
  app.use('/api/chats/:id/title', createRateLimiter({ windowMs: 60_000, max: 30 }));
  app.use('/api/sandbox', createRateLimiter({ windowMs: 60_000, max: 30 }));
  app.use('/api/tools', createRateLimiter({ windowMs: 60_000, max: 60 }));

  const storageOf = (req: express.Request) => (req as unknown as { storage: StorageAdapter }).storage;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      storageKind: authConfig.required ? 'supabase' : 'local',
    });
  });

  app.get('/api/bootstrap', async (req, res) => {
    const storage = storageOf(req);
    try {
      const state = await storage.getState();
      res.json({
        settings: sanitizeSettingsForClient(state.settings),
        projects: state.projects,
        chats: shrinkForResponse(state.chats),
        artifacts: state.artifacts,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        serverStatus: { gemini: Boolean(process.env.GEMINI_API_KEY), ...searchKeyStatus() },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load workspace' });
    }
  });

  app.put('/api/settings', async (req, res) => {
    const storage = storageOf(req);
    try {
      const current = await storage.getState();
      const incoming = req.body as AppSettings;
      if (!incoming || !Array.isArray(incoming.providers)) {
        return res.status(400).json({ error: 'Invalid settings payload' });
      }
      const merged0 = mergeMaskedSecrets(incoming, current.settings);
      const merged = authConfig.required ? hardenSettingsForMultiUser(merged0) : merged0;
      const saved = await storage.saveSettings(merged);
      res.json({ settings: sanitizeSettingsForClient(saved) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save settings' });
    }
  });

  app.post('/api/providers/test', async (req, res) => {
    const storage = storageOf(req);
    try {
      const incoming = req.body as ProviderProfile;
      const state = await storage.getState();
      const prev = state.settings.providers.find((p) => p.id === incoming.id);
      const resolved: ProviderProfile =
        incoming.authSecretRef?.startsWith('••••') && prev?.authSecretRef
          ? { ...incoming, authSecretRef: prev.authSecretRef }
          : incoming;
      const result = await testProviderConnection(resolved);
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Test failed', latencyMs: 0 });
    }
  });

  app.post('/api/supabase/test', async (req, res) => {
    const storage = storageOf(req);
    if (storage.kind === 'supabase') {
      return res.json({ ok: true, message: 'Your data is already saved directly in Supabase — no sync needed.', tablesReady: true });
    }
    try {
      const state = await storage.getState();
      const body = req.body as { url?: string; anonKeyRef?: string; schema?: string };
      const url = body.url ?? state.settings.supabase.url;
      let key = body.anonKeyRef ?? state.settings.supabase.anonKeyRef;
      if (key?.startsWith('••••')) {
        key = state.settings.supabase.anonKeyRef;
      }
      const result = await testSupabaseConnection({ url, key, schema: body.schema });
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Test failed' });
    }
  });

  app.post('/api/supabase/sync', async (req, res) => {
    const storage = storageOf(req);
    if (storage.kind === 'supabase') {
      return res.json({ ok: true, message: 'Your data is already saved directly in Supabase — no sync needed.', tablesReady: true });
    }
    try {
      const state = await storage.getState();
      const result = await pushStateToSupabase(
        {
          url: state.settings.supabase.url,
          key: state.settings.supabase.anonKeyRef,
          schema: state.settings.supabase.schema,
        },
        {
          projects: state.projects,
          chats: state.chats,
          artifacts: state.artifacts,
        }
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Sync failed' });
    }
  });

  app.post('/api/chats', async (req, res) => {
    const storage = storageOf(req);
    try {
      const state = await storage.getState();
      const now = new Date().toISOString();
      const body = (req.body || {}) as Partial<ChatSession>;
      const chat: ChatSession = {
        id: body.id || `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: body.title || 'New Conversation',
        projectId: body.projectId,
        pinned: Boolean(body.pinned),
        providerId: body.providerId || 'gemini',
        modelId: body.modelId || 'gemini-4-hydrogen',
        mode: body.mode || 'chat',
        thinkingTier: body.thinkingTier || 'high',
        enabledTools: body.enabledTools ?? state.settings.enabledBuiltinTools,
        messages: body.messages ?? [],
        createdAt: now,
        updatedAt: now,
      };
      const saved = await storage.upsertChat(chat);
      res.json({ chat: saved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create chat' });
    }
  });

  // Auto title (like Claude): short, same language as the conversation. Best-effort; the client calls it once.
  // Live model catalogue straight from each provider's API (cached 10 minutes)
  app.get('/api/models/live', async (req, res) => {
    const storage = storageOf(req);
    try {
      const { settings } = await storage.getState();
      res.json(await listLiveModels(settings.providers));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load models' });
    }
  });

  app.post('/api/chats/:id/title', async (req, res) => {
    const storage = storageOf(req);
    try {
      const chat = await storage.getChat(req.params.id);
      if (!chat) return res.status(404).json({ error: 'Chat not found' });
      const firstUser = chat.messages.find((m) => m.role === 'user');
      const firstAi = chat.messages.find((m) => m.role === 'assistant' && m.content);
      if (!firstUser || !firstAi) return res.json({ chat });
      const title = await generateChatTitle(firstUser.content, firstAi.content);
      if (!title) return res.json({ chat });
      const saved = await storage.upsertChat({ ...chat, title });
      res.json({ chat: saved });
    } catch {
      res.json({ chat: null });
    }
  });

  app.patch('/api/chats/:id', async (req, res) => {
    const storage = storageOf(req);
    try {
      const existing = await storage.getChat(req.params.id);
      if (!existing) return res.status(404).json({ error: 'Chat not found' });
      const patch = req.body as Partial<ChatSession>;
      const updated: ChatSession = {
        ...existing,
        ...patch,
        id: existing.id,
        updatedAt: new Date().toISOString(),
      };
      const saved = await storage.upsertChat(updated);
      res.json({ chat: saved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update chat' });
    }
  });

  app.delete('/api/chats/:id', async (req, res) => {
    const storage = storageOf(req);
    try {
      await storage.deleteChat(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete chat' });
    }
  });

  app.post('/api/chats/:id/send', async (req, res) => {
    const storage = storageOf(req);
    try {
      const chatId = req.params.id;
      const state = await storage.getState();
      let chat = await storage.getChat(chatId);

      const {
        prompt,
        attachments,
        providerId,
        modelId,
        mode,
        thinkingTier,
        enabledTools,
        projectId,
      } = req.body as {
        prompt: string;
        attachments?: ChatAttachment[];
        providerId?: string;
        modelId?: string;
        mode?: WorkspaceMode;
        thinkingTier?: ThinkingTier;
        enabledTools?: string[];
        projectId?: string;
      };

      if (!prompt || !prompt.trim()) {
        return res.status(400).json({ error: 'Prompt cannot be empty' });
      }

      if (storage.checkQuota) {
        const q = await storage.checkQuota(); // only checks; failed attempts are never counted
        if (!q.allowed) {
          return res.status(429).json({ error: `Daily message limit reached (${q.limit} per day). Please try again tomorrow.` });
        }
      }

      const now = new Date().toISOString();
      if (!chat) {
        chat = {
          id: chatId,
          title: prompt.trim().slice(0, 48),
          projectId,
          pinned: false,
          providerId: providerId || 'gemini',
          modelId: modelId || 'gemini-4-hydrogen',
          mode: mode || 'chat',
          thinkingTier: thinkingTier || 'high',
          enabledTools: enabledTools ?? state.settings.enabledBuiltinTools,
          messages: [],
          createdAt: now,
          updatedAt: now,
        };
      }

      if (chat.messages.length === 0 && (!chat.title || chat.title === 'New Conversation')) {
        chat.title = prompt.trim().slice(0, 54);
      }

      const userMessage: ChatMessage = {
        id: `msg_${Date.now()}_u`,
        role: 'user',
        content: prompt.trim(),
        attachments: attachments?.length ? attachments : undefined,
        mode: mode || chat.mode,
        thinkingTier: thinkingTier || chat.thinkingTier,
        createdAt: now,
      };

      const project = (projectId || chat.projectId)
        ? state.projects.find((p) => p.id === (projectId || chat!.projectId))
        : undefined;

      try {
        const result = await runChatTurn({
          session: chat,
          settings: state.settings,
          project,
          prompt: prompt.trim(),
          attachments,
          providerId,
          modelId,
          mode,
          thinkingTier,
          enabledTools,
        });

        const am = result.assistantMessage;
        if (am.error || (!am.content?.trim() && !am.mediaOutputs?.length && !result.createdArtifacts.length)) {
          return res.status(502).json({ error: am.error || 'The model returned an empty answer. Please try again.', retryable: true });
        }
        result.assistantMessage = authConfig.required ? limitMediaSize(result.assistantMessage) : result.assistantMessage;

        for (const art of result.createdArtifacts) {
          await storage.upsertArtifact(art);
        }

        const updatedChat: ChatSession = {
          ...chat,
          providerId: providerId || chat.providerId,
          modelId: modelId || chat.modelId,
          mode: mode || chat.mode,
          thinkingTier: thinkingTier || chat.thinkingTier,
          enabledTools: enabledTools ?? chat.enabledTools,
          lastInteractionId: result.updatedInteractionId ?? chat.lastInteractionId,
          messages: [...chat.messages, userMessage, result.assistantMessage],
          updatedAt: new Date().toISOString(),
        };

        await storage.upsertChat(updatedChat);
        // Count the message only now that an answer was produced and saved
        await storage.consumeQuota?.().catch(() => undefined);
        res.json({
          chat: updatedChat,
          assistantMessage: result.assistantMessage,
          createdArtifacts: result.createdArtifacts,
        });
      } catch (aiErr) {
        // A failed turn is NEVER saved (not the question, not the error text): the user can simply retry.
        const errText = aiErr instanceof Error ? aiErr.message : 'Model request failed';
        res.status(502).json({ error: errText, retryable: true });
      }
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
  });

  app.post('/api/projects', async (req, res) => {
    const storage = storageOf(req);
    try {
      const body = req.body as Partial<ProjectWorkspace>;
      if (!body.name?.trim()) return res.status(400).json({ error: 'Project name is required' });
      const now = new Date().toISOString();
      const project: ProjectWorkspace = {
        id: body.id || `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: body.name.trim(),
        description: body.description?.trim() || '',
        systemInstructions: body.systemInstructions || '',
        knowledgeNotes: body.knowledgeNotes || '',
        defaultModelId: body.defaultModelId || 'gemini-4-hydrogen',
        createdAt: body.createdAt || now,
        updatedAt: now,
      };
      const saved = await storage.upsertProject(project);
      res.json({ project: saved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save project' });
    }
  });

  app.delete('/api/projects/:id', async (req, res) => {
    const storage = storageOf(req);
    try {
      await storage.deleteProject(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project' });
    }
  });

  app.post('/api/artifacts', async (req, res) => {
    const storage = storageOf(req);
    try {
      const body = req.body as Partial<ArtifactItem>;
      if (!body.title?.trim() || !body.content) {
        return res.status(400).json({ error: 'Artifact title and content are required' });
      }
      const now = new Date().toISOString();
      const artifact: ArtifactItem = {
        id: body.id || `art_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        chatId: body.chatId || 'standalone',
        messageId: body.messageId,
        title: body.title.trim(),
        kind: body.kind || 'code',
        language: body.language || 'javascript',
        content: body.content,
        verified: body.verified,
        verificationNote: body.verificationNote,
        createdAt: body.createdAt || now,
        updatedAt: now,
      };
      const saved = await storage.upsertArtifact(artifact);
      res.json({ artifact: saved });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save artifact' });
    }
  });

  app.delete('/api/artifacts/:id', async (req, res) => {
    const storage = storageOf(req);
    try {
      await storage.deleteArtifact(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete artifact' });
    }
  });

  app.post('/api/sandbox/verify', async (req, res) => {
    const storage = storageOf(req);
    try {
      const { code, language, sampleInputJson } = req.body as {
        code: string;
        language?: string;
        sampleInputJson?: string;
      };
      const result = await verifyAndRunCode({ code, language, sampleInputJson });
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Sandbox failed' });
    }
  });

  app.post('/api/tools/run', async (req, res) => {
    const storage = storageOf(req);
    try {
      const { toolName, args } = req.body as { toolName: string; args: Record<string, unknown> };
      const state = await storage.getState();
      const step = await executeRegisteredTool(toolName, args || {}, state.settings);
      res.json({ step });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Tool execution failed' });
    }
  });

  return { app, authConfig, isProd, host };
}
