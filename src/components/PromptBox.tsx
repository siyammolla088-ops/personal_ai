import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowUp,
  Bot,
  Calculator,
  Check,
  ChevronDown,
  CloudSun,
  Code2,
  Globe,
  Image as ImageIcon,
  LayoutPanelTop,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import type { ChatAttachment, CustomWebhookTool, ProviderProfile, ThinkingTier, WorkspaceMode } from '../types';
import { BUILTIN_TOOLS, THINKING_TIERS, WORKSPACE_MODES } from '../constants/catalog';

interface PromptBoxProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  sending: boolean;
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  thinkingTier: ThinkingTier;
  onChangeThinkingTier: (tier: ThinkingTier) => void;
  enabledTools: string[];
  onToggleTool: (toolId: string) => void;
  customTools: CustomWebhookTool[];
  providers: ProviderProfile[];
  selectedProviderId: string;
  selectedModelId: string;
  onSelectModel: (providerId: string, modelId: string) => void;
  attachments: ChatAttachment[];
  onAddAttachments: (files: ChatAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  onOpenSettings?: () => void;
  liveModels?: Record<string, Array<{ id: string; label: string; capabilities: string[] }>>;
}

const MODE_ICON: Record<WorkspaceMode, typeof MessageSquare> = {
  chat: MessageSquare,
  agent: Bot,
  code: Code2,
  canvas: LayoutPanelTop,
  image: ImageIcon,
  video: Video,
};

const TOOL_ICON: Record<string, typeof Globe> = {
  web_search: Globe,
  code_sandbox: Code2,
  calculator: Calculator,
  weather: CloudSun,
  url_reader: Link2,
};

const PLACEHOLDER: Record<WorkspaceMode, string> = {
  chat: 'How can I help you today?',
  agent: 'Describe a goal — the agent will plan, use tools and verify…',
  code: 'Describe or paste code to write and verify…',
  canvas: 'Describe a page, diagram or document to build…',
  image: 'Describe the image you want…',
  video: 'Describe the video scene…',
};

function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors ${on ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
      <span className={`absolute h-[18px] w-[18px] rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-[2px]'}`} />
    </span>
  );
}

function Sheet({ onClose, align, children }: { onClose: () => void; align: 'left' | 'right'; children: ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 md:bg-transparent" onClick={onClose} />
      <div
        role="dialog"
        className={`pai-fade fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-3 pb-6 shadow-2xl dark:border-slate-700 dark:bg-slate-800 md:absolute md:inset-x-auto md:bottom-full md:mb-3 md:w-[380px] md:rounded-2xl md:pb-3 ${
          align === 'left' ? 'md:left-0' : 'md:right-0'
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        {children}
      </div>
    </>
  );
}

const sectionTitle = 'px-2 pb-1.5 pt-3 text-[12px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400';

export function PromptBox(props: PromptBoxProps) {
  const {
    value, onChange, onSubmit, sending, mode, onChangeMode, thinkingTier, onChangeThinkingTier,
    enabledTools, onToggleTool, customTools, providers, selectedProviderId, selectedModelId,
    onSelectModel, attachments, onAddAttachments, onRemoveAttachment, onOpenSettings, liveModels = {},
  } = props;
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  const [panel, setPanel] = useState<null | 'plus' | 'model'>(null);
  const [listening, setListening] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);

  // auto-grow textarea (max ~8 lines)
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const canSend = !sending && (value.trim().length > 0 || attachments.length > 0);

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) {
      e.preventDefault();
      if (canSend) onSubmit();
    }
  };

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const out: ChatAttachment[] = [];
    for (const file of files.slice(0, 5)) {
      const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (file.type.startsWith('image/')) {
        const b64 = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
          r.readAsDataURL(file);
        });
        out.push({ id, name: file.name, mimeType: file.type, size: file.size, dataBase64: b64 });
      } else {
        out.push({ id, name: file.name, mimeType: file.type || 'text/plain', size: file.size, textPreview: (await file.text()).slice(0, 20000) });
      }
    }
    onAddAttachments(out);
    e.target.value = '';
    setPanel(null);
  };

  const SpeechRec =
    typeof window !== 'undefined'
      ? ((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition)
      : undefined;

  const toggleVoice = () => {
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }
    if (!SpeechRec) return;
    const rec = new (SpeechRec as new () => {
      lang: string; interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void; onerror: () => void; start: () => void; stop: () => void;
    })();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const t = ev.results?.[0]?.[0]?.transcript;
      if (t) onChange((value ? value + ' ' : '') + t);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const enabledProviders = providers.filter((p) => p.enabled);
  const currentProvider = providers.find((p) => p.id === selectedProviderId);
  const currentModel = currentProvider?.models.find((m) => m.id === selectedModelId);
  const modelLabel = currentModel?.label ?? liveModels[selectedProviderId]?.find((m) => m.id === selectedModelId)?.label ?? selectedModelId;
  const tier = THINKING_TIERS.find((t) => t.id === thinkingTier);
  const activeMode = WORKSPACE_MODES.find((m) => m.id === mode);
  const toolCount = enabledTools.length;

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-4 sm:pb-5">
      <div className="relative rounded-[26px] border border-slate-200 bg-white shadow-[0_2px_18px_rgba(40,30,20,0.07)] transition-colors focus-within:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:shadow-none dark:focus-within:border-slate-600">
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3.5">
            {attachments.map((a) => (
              <span key={a.id} className="flex max-w-[220px] items-center gap-1.5 rounded-lg bg-slate-100 py-1.5 pl-2.5 pr-1.5 text-[13px] text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{a.name}</span>
                <button type="button" aria-label={`Remove ${a.name}`} onClick={() => onRemoveAttachment(a.id)} className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={areaRef}
          value={value}
          rows={1}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          placeholder={PLACEHOLDER[mode]}
          aria-label="Message Personal AI"
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pb-1 pt-4 text-[16px] leading-6 text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-50 dark:placeholder:text-slate-500"
        />

        <button
          type="button"
          onClick={() => setPanel('plus')}
          className="mx-4 mb-1 mt-0.5 flex max-w-[calc(100%-2rem)] items-center gap-1 truncate text-[13px] text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <span className="truncate">
            {activeMode?.shortLabel} · Think: {tier?.label}
            {toolCount > 0 ? ` · ${toolCount} tool${toolCount > 1 ? 's' : ''}` : ''}
          </span>
        </button>

        <div className="flex items-center gap-1 px-2.5 pb-2.5">
          <button
            type="button"
            onClick={() => setPanel(panel === 'plus' ? null : 'plus')}
            aria-label="Add files, choose mode, thinking and tools"
            aria-expanded={panel === 'plus'}
            className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Plus className="h-6 w-6" strokeWidth={1.75} />
          </button>
          <input ref={fileRef} type="file" multiple hidden onChange={onFiles} accept="image/*,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.sql,.csv,.html,.css" />

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => setPanel(panel === 'model' ? null : 'model')}
            aria-expanded={panel === 'model'}
            aria-label="Choose model"
            className="flex h-10 max-w-[190px] items-center gap-1 rounded-full px-2.5 text-[14px] text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <span className="truncate">{modelLabel}</span>
            <ChevronDown className="h-4 w-4 shrink-0" />
          </button>

          {SpeechRec && (
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? 'Stop dictation' : 'Dictate'}
              className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 ${listening ? 'text-rose-500' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>
          )}

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canSend}
            aria-label="Send message"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-500 text-white transition-colors hover:bg-amber-600 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-700 dark:disabled:text-slate-500"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" strokeWidth={2.25} />}
          </button>
        </div>

        {panel === 'plus' && (
          <Sheet align="left" onClose={() => setPanel(null)}>
            <button type="button" onClick={() => fileRef.current?.click()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[15px] text-slate-900 hover:bg-slate-100 dark:text-slate-50 dark:hover:bg-slate-700">
              <Paperclip className="h-5 w-5 text-slate-500 dark:text-slate-400" />
              Add photos or files
            </button>

            <div className={sectionTitle}>Mode</div>
            <div className="grid grid-cols-2 gap-1.5 px-1">
              {WORKSPACE_MODES.map((m) => {
                const Icon = MODE_ICON[m.id];
                const on = m.id === mode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeMode(m.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-[14px] transition-colors ${
                      on
                        ? 'border-amber-500 bg-amber-500/10 text-slate-900 dark:text-slate-50'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700/50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${on ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}`} />
                    <span className="truncate">{m.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            <p className="px-2 pt-1.5 text-[13px] text-slate-500 dark:text-slate-400">{activeMode?.description}</p>

            <div className={sectionTitle}>Thinking</div>
            <div className="grid grid-cols-5 gap-1 px-1">
              {THINKING_TIERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeThinkingTier(t.id)}
                  className={`rounded-lg py-2 text-[13px] font-medium transition-colors ${
                    t.id === thinkingTier ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <p className="px-2 pt-1.5 text-[13px] text-slate-500 dark:text-slate-400">{tier?.hint}</p>

            <div className={sectionTitle}>Tools</div>
            {[...BUILTIN_TOOLS, ...customTools.filter((t) => t.enabled !== false).map((t) => ({ id: t.id, name: t.name, description: t.description }))].map((t) => {
              const Icon = TOOL_ICON[t.id] ?? Wrench;
              const on = enabledTools.includes(t.id);
              return (
                <button key={t.id} type="button" role="switch" aria-checked={on} onClick={() => onToggleTool(t.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700">
                  <Icon className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] text-slate-900 dark:text-slate-50">{t.name}</span>
                    <span className="block truncate text-[12.5px] text-slate-500 dark:text-slate-400">{t.description}</span>
                  </span>
                  <Switch on={on} />
                </button>
              );
            })}
          </Sheet>
        )}

        {panel === 'model' && (
          <Sheet align="right" onClose={() => setPanel(null)}>
            {enabledProviders.map((prov) => {
              const staticIds = new Set(prov.models.map((m) => m.id));
              const extra = (liveModels[prov.id] ?? []).filter((m) => !staticIds.has(m.id));
              const rows = [
                ...prov.models.map((m) => ({ id: m.id, label: m.label, caps: m.capabilities as string[], note: m.tierNote })),
                ...(showAll[prov.id] ? extra.map((m) => ({ id: m.id, label: m.label, caps: m.capabilities as string[], note: 'live' })) : []),
              ];
              return (
                <div key={prov.id}>
                  <div className={sectionTitle}>{prov.name}</div>
                  {rows.map((m) => {
                    const on = prov.id === selectedProviderId && m.id === selectedModelId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          onSelectModel(prov.id, m.id);
                          setPanel(null);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] text-slate-900 dark:text-slate-50">{m.label}</span>
                          <span className="block truncate text-[12.5px] text-slate-500 dark:text-slate-400">
                            {m.caps.filter((c) => c !== 'text').join(' · ') || 'text'}
                            {m.note ? ` · ${m.note}` : ''}
                          </span>
                        </span>
                        {on && <Check className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />}
                      </button>
                    );
                  })}
                  {extra.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAll((p) => ({ ...p, [prov.id]: !p[prov.id] }))}
                      className="w-full rounded-xl px-3 py-2.5 text-left text-[14px] text-amber-700 hover:bg-slate-100 dark:text-amber-400 dark:hover:bg-slate-700"
                    >
                      {showAll[prov.id] ? 'Show fewer' : `Show all ${extra.length} more models (live)`}
                    </button>
                  )}
                </div>
              );
            })}
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  setPanel(null);
                  onOpenSettings();
                }}
                className="mt-2 flex w-full items-center justify-center rounded-xl border border-slate-200 px-3 py-2.5 text-[14px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700/50"
              >
                Add or manage providers in Settings
              </button>
            )}
          </Sheet>
        )}
      </div>
      <p className="mt-2 hidden text-center text-[12px] text-slate-500 dark:text-slate-400 sm:block">
        Personal AI can make mistakes. Please double-check important answers.
      </p>
    </div>
  );
}
