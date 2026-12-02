import { useEffect, useMemo, useState } from 'react';
import { api, type LiveModelInfo } from './services/api';
import { getUserProfile } from './services/auth';
import type { ChatMessage } from './types';
import { CloseAiLogo } from './components/CloseAiLogo';
import { ConfirmDialog, RenameDialog, Toast } from './components/Dialogs';
import type {
  ActiveNav,
  AppSettings,
  ArtifactItem,
  ChatAttachment,
  ChatSession,
  ProjectWorkspace,
  ThinkingTier,
  WorkspaceMode,
} from './types';
import { Sidebar } from './components/Sidebar';
import { HeaderBar } from './components/HeaderBar';
import { MessageList } from './components/MessageList';
import { PromptBox } from './components/PromptBox';
import { ArtifactPanel } from './components/ArtifactPanel';
import { CodeStudioView } from './components/CodeStudioView';
import { WorkflowsView } from './components/WorkflowsView';
import { ProjectsView } from './components/ProjectsView';
import { ArtifactsGalleryView } from './components/ArtifactsGalleryView';
import { SettingsDashboard } from './components/SettingsDashboard';
import { CommandPalette } from './components/CommandPalette';

interface TurnSnapshot {
  targetId: string;
  text: string;
  attachments: ChatAttachment[];
  providerId: string;
  modelId: string;
  mode: WorkspaceMode;
  thinkingTier: ThinkingTier;
  enabledTools: string[];
  projectId?: string;
  /** chat id the failed turn belongs to on screen (null = a brand-new chat) */
  displayChatId: string | null;
  error: string;
}

export default function App({ onSignOut }: { onSignOut?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [liveModels, setLiveModels] = useState<Record<string, LiveModelInfo[]>>({});
  const [serverStatus, setServerStatus] = useState<{ gemini: boolean; tavily: boolean; serper: boolean; brave: boolean } | undefined>(undefined);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [projects, setProjects] = useState<ProjectWorkspace[]>([]);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);

  const [activeNav, setActiveNav] = useState<ActiveNav>('chats');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [artifactOpen, setArtifactOpen] = useState(false);
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactItem | null>(null);

  // Code Studio pre-fill state
  const [sandboxPrefill, setSandboxPrefill] = useState<{ code?: string; language?: string }>({});

  // Composer state
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState('gemini');
  const [selectedModelId, setSelectedModelId] = useState('gemini-4-hydrogen');
  const [mode, setMode] = useState<WorkspaceMode>('chat');
  const [thinkingTier, setThinkingTier] = useState<ThinkingTier>('high');
  const [enabledTools, setEnabledTools] = useState<string[]>([
    'web_search',
    'code_sandbox',
    'calculator',
    'weather',
    'url_reader',
  ]);
  const [draftProjectId, setDraftProjectId] = useState<string | undefined>(undefined);

  // A turn that failed is kept ONLY here (never saved to the database, gone after a refresh).
  const [pendingTurn, setPendingTurn] = useState<TurnSnapshot | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<ChatSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatSession | null>(null);
  const [deleting, setDeleting] = useState(false);
  const profile = useMemo(() => getUserProfile(), []);

  // Dark / Light Mode state synced with <html class="dark">
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem('personal_ai_theme');
    return saved ? saved === 'dark' : true;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('personal_ai_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // Bootstrap workspace data from server
  useEffect(() => {
    let mounted = true;
    api
      .bootstrap()
      .then((data) => {
        if (!mounted) return;
        setSettings(data.settings);
        setGeminiConfigured(data.geminiConfigured);
        setProjects(data.projects);
        setChats(data.chats);
        setArtifacts(data.artifacts);
        setEnabledTools(data.settings.enabledBuiltinTools);
        setServerStatus(data.serverStatus);
        // Live model catalogue from each provider (never blocks the page)
        api.liveModels().then((r) => mounted && setLiveModels(r.models)).catch(() => undefined);
        if (data.chats.length > 0) {
          setActiveChatId(data.chats[0].id);
          setSelectedProviderId(data.chats[0].providerId);
          setSelectedModelId(data.chats[0].modelId);
          setMode(data.chats[0].mode);
          setThinkingTier(data.chats[0].thinkingTier);
          setEnabledTools(data.chats[0].enabledTools);
        }
      })
      .catch((err) => {
        if (mounted) setLoadError(err instanceof Error ? err.message : 'Failed to connect to server');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((p) => !p);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setSidebarOpen((p) => !p);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setActiveNav('settings');
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const chatArtifacts = useMemo(() => {
    if (!activeChat) return artifacts;
    const scoped = artifacts.filter((a) => a.chatId === activeChat.id);
    return scoped.length > 0 ? scoped : artifacts;
  }, [artifacts, activeChat]);

  const handleToggleTool = (toolId: string) => {
    setEnabledTools((prev) =>
      prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [...prev, toolId]
    );
  };

  const runTurn = async (snap: TurnSnapshot) => {
    setSending(true);
    setPendingTurn(null);
    const previous = chats.find((c) => c.id === snap.targetId);
    const nowIso = new Date().toISOString();
    const optimisticUser: ChatMessage = {
      id: `temp_${Date.now()}`,
      role: 'user',
      content: snap.text,
      attachments: snap.attachments.length ? snap.attachments : undefined,
      createdAt: nowIso,
    };
    const optimistic: ChatSession = previous
      ? { ...previous, messages: [...previous.messages, optimisticUser] }
      : {
          id: snap.targetId,
          title: snap.text.slice(0, 50),
          projectId: snap.projectId,
          pinned: false,
          providerId: snap.providerId,
          modelId: snap.modelId,
          mode: snap.mode,
          thinkingTier: snap.thinkingTier,
          enabledTools: snap.enabledTools,
          createdAt: nowIso,
          updatedAt: nowIso,
          messages: [optimisticUser],
        };

    setActiveChatId(snap.targetId);
    setChats((prev) =>
      prev.some((c) => c.id === snap.targetId) ? prev.map((c) => (c.id === snap.targetId ? optimistic : c)) : [optimistic, ...prev]
    );

    try {
      const res = await api.sendMessage(snap.targetId, {
        prompt: snap.text,
        attachments: snap.attachments,
        providerId: snap.providerId,
        modelId: snap.modelId,
        mode: snap.mode,
        thinkingTier: snap.thinkingTier,
        enabledTools: snap.enabledTools,
        projectId: snap.projectId,
      });
      if (res.chat) setChats((prev) => prev.map((c) => (c.id === snap.targetId ? res.chat : c)));
      if (res.createdArtifacts && res.createdArtifacts.length > 0) {
        setArtifacts((prev) => [...res.createdArtifacts, ...prev]);
        setSelectedArtifact(res.createdArtifacts[0]);
        setArtifactOpen(true);
      }
      // Claude-style automatic title after the first exchange (best effort, never blocks the answer)
      if (res.chat && res.chat.messages.length <= 2) {
        api
          .generateTitle(snap.targetId)
          .then((r) => {
            const t = r.chat?.title;
            if (t) setChats((prev) => prev.map((c) => (c.id === snap.targetId ? { ...c, title: t } : c)));
          })
          .catch(() => undefined);
      }
    } catch (err) {
      // Failure: undo the optimistic message everywhere. Nothing was saved on the server either.
      setChats((prev) => (previous ? prev.map((c) => (c.id === snap.targetId ? previous : c)) : prev.filter((c) => c.id !== snap.targetId)));
      setActiveChatId(previous ? snap.targetId : null);
      setPendingTurn({ ...snap, displayChatId: previous ? snap.targetId : null, error: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setSending(false);
    }
  };

  const handleSendPrompt = () => {
    const text = promptInput.trim();
    if ((!text && attachments.length === 0) || sending) return;
    const snap: TurnSnapshot = {
      targetId: activeChatId || `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: text || 'Please analyze the attached file(s).',
      attachments: [...attachments],
      providerId: selectedProviderId,
      modelId: selectedModelId,
      mode,
      thinkingTier,
      enabledTools: [...enabledTools],
      projectId: draftProjectId,
      displayChatId: activeChatId,
      error: '',
    };
    setPromptInput('');
    setAttachments([]);
    void runTurn(snap);
  };

  const handleEditPending = () => {
    if (!pendingTurn) return;
    setPromptInput(pendingTurn.text);
    setAttachments(pendingTurn.attachments);
    setPendingTurn(null);
  };

  const handleNewChat = () => {
    setActiveChatId(null);
    setActiveNav('chats');
    setPromptInput('');
    setAttachments([]);
    setPendingTurn(null);
    setDraftProjectId(undefined);
  };

  const handleSelectChat = (chatId: string) => {
    const found = chats.find((c) => c.id === chatId);
    setActiveChatId(chatId);
    setActiveNav('chats');
    setPendingTurn(null);
    if (found) {
      setSelectedProviderId(found.providerId);
      setSelectedModelId(found.modelId);
      setMode(found.mode);
      setThinkingTier(found.thinkingTier);
      setEnabledTools(found.enabledTools);
    }
  };

  const handleTogglePin = async (chat: ChatSession) => {
    try {
      const res = await api.updateChat(chat.id, { pinned: !chat.pinned });
      setChats((prev) => prev.map((c) => (c.id === chat.id ? res.chat : c)));
    } catch {
      setToast('Could not update the chat. Check your connection and try again.');
    }
  };

  const handleRenameChat = async (chat: ChatSession, title: string) => {
    setRenameTarget(null);
    try {
      const res = await api.updateChat(chat.id, { title });
      setChats((prev) => prev.map((c) => (c.id === chat.id ? { ...c, title: res.chat.title } : c)));
    } catch {
      setToast('Could not rename the chat. Please try again.');
    }
  };

  const confirmDeleteChat = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteChat(deleteTarget.id); // removes the chat and its artifacts from the cloud database
      const id = deleteTarget.id;
      setChats((prev) => prev.filter((c) => c.id !== id));
      setArtifacts((prev) => prev.filter((a) => a.chatId !== id));
      if (activeChatId === id) setActiveChatId(null);
      setDeleteTarget(null);
    } catch {
      setToast('Could not delete the chat. Check your connection and try again.');
    } finally {
      setDeleting(false);
    }
  };


  if (loading) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400">
        <CloseAiLogo className="h-10 w-10 animate-spin [animation-duration:3s]" />
        <span className="text-[15px]">Loading Personal AI…</span>
      </div>
    );
  }

  if (loadError || !settings) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center dark:bg-slate-900">
        <p className="max-w-sm text-[15px] text-rose-600 dark:text-rose-400">{loadError || 'Unable to load your workspace.'}</p>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-amber-500 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-amber-600">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#262624] dark:text-slate-100">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeNav={activeNav}
        onSelectNav={(nav) => setActiveNav(nav)}
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onTogglePin={handleTogglePin}
        onRenameChat={(c) => setRenameTarget(c)}
        onDeleteChat={(c) => setDeleteTarget(c)}
        userName={profile.name}
        userEmail={profile.email}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onSignOut={onSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          onOpenSidebar={() => setSidebarOpen(true)}
          activeNav={activeNav}
          chat={activeChat ?? null}
          onRename={(c) => setRenameTarget(c)}
          onTogglePin={handleTogglePin}
          onDelete={(c) => setDeleteTarget(c)}
          isDark={isDark}
          onToggleTheme={() => setIsDark((p) => !p)}
          artifactOpen={artifactOpen}
          onToggleArtifactPanel={() => setArtifactOpen((p) => !p)}
          artifactCount={chatArtifacts.length}
          onNewChat={handleNewChat}
        />

        <main className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {activeNav === 'chats' && (
              <>
                <MessageList
                  messages={activeChat?.messages ?? []}
                  sending={sending}
                  artifacts={artifacts}
                  onOpenArtifact={(art) => {
                    setSelectedArtifact(art);
                    setArtifactOpen(true);
                  }}
                  onVerifyInSandbox={(code, language) => {
                    setSandboxPrefill({ code, language });
                    setActiveNav('code');
                  }}
                  onPickStarterPrompt={(prompt) => setPromptInput(prompt)}
                  greetingName={profile.name}
                  pending={
                    pendingTurn && pendingTurn.displayChatId === activeChatId
                      ? { text: pendingTurn.text, attachments: pendingTurn.attachments, error: pendingTurn.error }
                      : null
                  }
                  onRetry={() => pendingTurn && void runTurn(pendingTurn)}
                  onEditPending={handleEditPending}
                />
                <PromptBox
                  value={promptInput}
                  onChange={setPromptInput}
                  onSubmit={handleSendPrompt}
                  sending={sending}
                  mode={mode}
                  onChangeMode={setMode}
                  thinkingTier={thinkingTier}
                  onChangeThinkingTier={setThinkingTier}
                  enabledTools={enabledTools}
                  onToggleTool={handleToggleTool}
                  customTools={settings.customTools}
                  providers={settings.providers}
                  selectedProviderId={selectedProviderId}
                  selectedModelId={selectedModelId}
                  onSelectModel={(pId, mId) => {
                    setSelectedProviderId(pId);
                    setSelectedModelId(mId);
                  }}
                  onOpenSettings={() => setActiveNav('settings')}
                  liveModels={liveModels}
                  attachments={attachments}
                  onAddAttachments={(files) => setAttachments((prev) => [...prev, ...files])}
                  onRemoveAttachment={(id) =>
                    setAttachments((prev) => prev.filter((a) => a.id !== id))
                  }
                />
              </>
            )}

            {activeNav === 'code' && (
              <CodeStudioView
                key={`${sandboxPrefill.language}-${sandboxPrefill.code?.slice(0, 20)}`}
                initialCode={sandboxPrefill.code}
                initialLanguage={sandboxPrefill.language}
              />
            )}

            {activeNav === 'workflows' && (
              <WorkflowsView
                onLaunchWorkflow={(wf) => {
                  setMode(wf.mode);
                  setThinkingTier(wf.thinkingTier);
                  setEnabledTools(wf.tools);
                  setPromptInput(wf.prompt);
                  setActiveChatId(null);
                  setActiveNav('chats');
                }}
              />
            )}

            {activeNav === 'projects' && (
              <ProjectsView
                projects={projects}
                onSaveProject={async (proj) => {
                  const res = await api.saveProject(proj);
                  setProjects((prev) => [res.project, ...prev.filter((p) => p.id !== res.project.id)]);
                }}
                onDeleteProject={async (id) => {
                  await api.deleteProject(id);
                  setProjects((prev) => prev.filter((p) => p.id !== id));
                }}
                onStartChatInProject={(proj) => {
                  handleNewChat();
                  setDraftProjectId(proj.id);
                  setSelectedModelId(proj.defaultModelId || 'gemini-4-hydrogen');
                }}
              />
            )}

            {activeNav === 'artifacts' && (
              <ArtifactsGalleryView
                artifacts={artifacts}
                onInspectArtifact={(art) => {
                  setSelectedArtifact(art);
                  setArtifactOpen(true);
                }}
                onDeleteArtifact={async (id) => {
                  await api.deleteArtifact(id);
                  setArtifacts((prev) => prev.filter((a) => a.id !== id));
                  if (selectedArtifact?.id === id) setSelectedArtifact(null);
                }}
              />
            )}

            {activeNav === 'settings' && (
              <SettingsDashboard
                settings={settings}
                geminiConfigured={geminiConfigured}
                serverStatus={serverStatus}
                liveModels={liveModels}
                userName={profile.name}
                userEmail={profile.email}
                onSaveSettings={async (next) => {
                  const res = await api.saveSettings(next);
                  setSettings(res.settings);
                  api.liveModels().then((r) => setLiveModels(r.models)).catch(() => undefined); // refresh after keys change
                }}
              />
            )}
          </div>

          {artifactOpen && (
            <ArtifactPanel
              artifact={selectedArtifact}
              artifacts={chatArtifacts}
              onSelectArtifact={(art) => setSelectedArtifact(art)}
              onClose={() => setArtifactOpen(false)}
              onVerifyInSandbox={(code, language) => {
                setSandboxPrefill({ code, language });
                setActiveNav('code');
              }}
            />
          )}
        </main>
      </div>

      <RenameDialog
        open={Boolean(renameTarget)}
        initial={renameTarget?.title ?? ''}
        onSave={(t) => renameTarget && void handleRenameChat(renameTarget, t)}
        onCancel={() => setRenameTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete chat?"
        body={`“${deleteTarget?.title ?? ''}” will be permanently deleted from your account, including its artifacts. This can't be undone.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={() => void confirmDeleteChat()}
        onCancel={() => setDeleteTarget(null)}
      />
      <Toast message={toast} onClose={() => setToast(null)} />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        chats={chats}
        onSelectChat={handleSelectChat}
        onSelectNav={(nav) => setActiveNav(nav)}
        onNewChat={handleNewChat}
      />
    </div>
  );
}
