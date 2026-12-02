import { useMemo, useState } from 'react';
import { BookOpen, Check, Cpu, Globe, Plus, Search, Shield, SlidersHorizontal, Trash2, User, Wrench, X } from 'lucide-react';
import type { AppSettings, CustomWebhookTool, ProviderProfile } from '../types';
import { BUILTIN_TOOLS } from '../constants/catalog';
import { api } from '../services/api';
import { Badge, Button, Card, PageShell, Row, Section, Select, TextArea, TextInput, Toggle } from './ui';

interface SettingsDashboardProps {
  settings: AppSettings;
  geminiConfigured: boolean;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  serverStatus?: { gemini: boolean; tavily: boolean; serper: boolean; brave: boolean };
  liveModels?: Record<string, Array<{ id: string; label: string }>>;
  userName?: string;
  userEmail?: string;
}

type SectionId = 'models' | 'search' | 'tools' | 'behavior' | 'account' | 'guide';

const SECTIONS: Array<{ id: SectionId; label: string; icon: typeof Cpu }> = [
  { id: 'models', label: 'Models & providers', icon: Cpu },
  { id: 'search', label: 'Web search', icon: Globe },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'behavior', label: 'Behavior', icon: SlidersHorizontal },
  { id: 'account', label: 'Account & data', icon: User },
  { id: 'guide', label: 'Guide', icon: BookOpen },
];

const PRESETS: Array<{ name: string; kind: ProviderProfile['kind']; baseUrl: string }> = [
  { name: 'OpenAI', kind: 'openai-compatible', baseUrl: 'https://api.openai.com/v1' },
  { name: 'DeepSeek', kind: 'openai-compatible', baseUrl: 'https://api.deepseek.com/v1' },
  { name: 'Groq', kind: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1' },
  { name: 'Together AI', kind: 'openai-compatible', baseUrl: 'https://api.together.xyz/v1' },
  { name: 'OpenRouter', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1' },
  { name: 'Mistral', kind: 'openai-compatible', baseUrl: 'https://api.mistral.ai/v1' },
  { name: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1' },
  { name: 'My own server (OpenAI-style)', kind: 'openai-compatible', baseUrl: '' },
];

const TOOL_HELP: Record<string, string> = {
  web_search: 'Looks things up on the live internet and returns sources. Uses Gemini’s own Google Search first, then Tavily, Serper, Brave as automatic backups.',
  code_sandbox: 'Runs JavaScript/TypeScript in an isolated sandbox so the AI can test its code before showing it to you. Python/GPU code is checked for syntax only.',
  calculator: 'Exact maths (money, percentages, unit maths). Prevents the AI from guessing numbers.',
  weather: 'Current weather for any city, from the open Open-Meteo service.',
  url_reader: 'Opens a public web page you paste and reads its text so the AI can summarise or answer from it.',
};

export function SettingsDashboard({ settings, geminiConfigured, onSaveSettings, serverStatus, liveModels, userName, userEmail }: SettingsDashboardProps) {
  const [section, setSection] = useState<SectionId>('models');
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [tests, setTests] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings]);
  const set = (fn: (d: AppSettings) => void) => setDraft((prev) => { const n = structuredClone(prev); fn(n); return n; });

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await onSaveSettings(draft);
      setNotice({ ok: true, text: 'Saved' });
      setTimeout(() => setNotice(null), 2500);
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  const testProvider = async (p: ProviderProfile) => {
    setTests((t) => ({ ...t, [p.id]: 'Testing…' }));
    try {
      const r = await api.testProvider(p);
      setTests((t) => ({ ...t, [p.id]: `${r.ok ? '✓' : '✕'} ${r.message}` }));
    } catch (e) {
      setTests((t) => ({ ...t, [p.id]: `✕ ${e instanceof Error ? e.message : 'Test failed'}` }));
    }
  };

  const status = (ok: boolean | undefined) => (ok ? <Badge tone="good">Key set on server</Badge> : <Badge tone="warn">No key on server</Badge>);
  const enabledTools = draft.enabledBuiltinTools;

  return (
    <PageShell title="Settings" subtitle="Everything about how Personal AI behaves lives here. Changes apply to your account only." width="max-w-5xl">
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        <nav aria-label="Settings sections" className="-mx-4 flex shrink-0 gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:w-52 md:flex-col md:overflow-visible md:px-0">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-[14.5px] transition-colors md:w-full ${
                section === s.id ? 'bg-slate-200/70 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-50' : 'text-slate-600 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
              }`}
            >
              <s.icon className="h-[18px] w-[18px]" />
              {s.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0 flex-1">
          {section === 'models' && (
            <>
              <Section title="Models & providers" description="Add any AI company’s API. Models are fetched live from each provider, so new models appear here by themselves.">
                <div className="space-y-4">
                  {draft.providers.map((p, i) => {
                    const live = liveModels?.[p.id] ?? [];
                    const isGemini = p.kind === 'gemini';
                    return (
                      <Card key={p.id}>
                        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-[16px] font-semibold text-slate-900 dark:text-slate-50">{p.name}</h3>
                              {isGemini ? status(serverStatus?.gemini ?? geminiConfigured) : <Badge tone={p.enabled ? 'good' : 'neutral'}>{p.enabled ? 'On' : 'Off'}</Badge>}
                              {live.length > 0 && <Badge>{live.length} models live</Badge>}
                            </div>
                            <p className="mt-1 text-[13.5px] text-slate-500 dark:text-slate-400">
                              {isGemini ? 'Primary engine. The API key is stored safely on the server by the site owner.' : p.notes || `${p.kind === 'anthropic' ? 'Claude API' : 'OpenAI-compatible API'}`}
                            </p>
                          </div>
                          {!isGemini && <Toggle checked={p.enabled} onChange={(v) => set((d) => { d.providers[i].enabled = v; })} label={`Enable ${p.name}`} />}
                        </div>
                        {!isGemini && (
                          <div className="mt-3">
                            <Row stacked label="API key" description="Stored privately in your account. Never shown again after saving.">
                              <TextInput type="password" autoComplete="off" placeholder="Paste your API key" value={p.authSecretRef ?? ''} onChange={(e) => set((d) => { d.providers[i].authSecretRef = e.target.value; })} />
                            </Row>
                            <Row stacked label="Endpoint URL">
                              <TextInput value={p.baseUrl ?? ''} placeholder="https://…/v1" onChange={(e) => set((d) => { d.providers[i].baseUrl = e.target.value; })} />
                            </Row>
                            <Row stacked label="Default model" description={live.length ? 'Pick from the live list or type any model id.' : 'Save your key, then the live model list appears here.'}>
                              <TextInput list={`models-${p.id}`} value={p.defaultModel} onChange={(e) => set((d) => { d.providers[i].defaultModel = e.target.value; })} />
                              <datalist id={`models-${p.id}`}>{live.slice(0, 300).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</datalist>
                            </Row>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2 px-4 pb-4 pt-3 sm:px-5">
                          <Button onClick={() => testProvider(p)}>Test connection</Button>
                          {!isGemini && (
                            <Button variant="danger" onClick={() => set((d) => { d.providers.splice(i, 1); })}>
                              <Trash2 className="h-4 w-4" /> Remove
                            </Button>
                          )}
                          {tests[p.id] && <span className="text-[13.5px] text-slate-600 dark:text-slate-300">{tests[p.id]}</span>}
                        </div>
                      </Card>
                    );
                  })}
                </div>

                {adding ? (
                  <Card className="mt-4 p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-50">Choose a provider</h3>
                      <button type="button" aria-label="Close" onClick={() => setAdding(false)} className="rounded-lg p-1.5 hover:bg-slate-200/60 dark:hover:bg-slate-700"><X className="h-4 w-4" /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {PRESETS.map((pr) => (
                        <button
                          key={pr.name}
                          type="button"
                          onClick={() => {
                            set((d) => {
                              d.providers.push({ id: `p_${Date.now().toString(36)}`, name: pr.name, kind: pr.kind, enabled: true, baseUrl: pr.baseUrl, authSecretRef: '', defaultModel: '', models: [] });
                            });
                            setAdding(false);
                          }}
                          className="rounded-xl border border-slate-200 px-3 py-3 text-left text-[14px] text-slate-800 hover:border-amber-500 dark:border-slate-600 dark:text-slate-100"
                        >
                          {pr.name}
                        </button>
                      ))}
                    </div>
                  </Card>
                ) : (
                  <Button className="mt-4" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add provider</Button>
                )}
              </Section>
            </>
          )}

          {section === 'search' && (
            <Section title="Web search" description="How the AI looks things up online. It always tries the cheapest/free option first and moves on automatically when a limit is reached.">
              <Card>
                <Row label="Search order" description="You do not need to do anything; this is the automatic order.">
                  <span />
                </Row>
                {[
                  { n: 1, name: 'Gemini Google Search', note: 'Built into the model. Uses the free monthly quota first.', ok: serverStatus?.gemini ?? geminiConfigured },
                  { n: 2, name: 'Tavily', note: 'AI-friendly search API.', ok: serverStatus?.tavily },
                  { n: 3, name: 'Serper (Google results)', note: 'Fast Google results.', ok: serverStatus?.serper },
                  { n: 4, name: 'Brave Search', note: 'Independent search index.', ok: serverStatus?.brave },
                  { n: 5, name: 'DuckDuckGo', note: 'Free last resort, limited results.', ok: true },
                ].map((e) => (
                  <div key={e.n} className="flex items-center gap-3 border-b border-slate-200/80 px-4 py-3.5 last:border-b-0 dark:border-slate-700/60 sm:px-5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[13px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-200">{e.n}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] text-slate-900 dark:text-slate-50">{e.name}</div>
                      <div className="text-[13px] text-slate-500 dark:text-slate-400">{e.note}</div>
                    </div>
                    {e.ok ? <Badge tone="good">Ready</Badge> : <Badge>Not set up</Badge>}
                  </div>
                ))}
              </Card>
              <Card className="mt-4">
                <Row stacked label="Start with" description="This engine is tried first. The others stay as automatic backups.">
                  <Select value={draft.searchBackend.engine} onChange={(e) => set((d) => { d.searchBackend.engine = e.target.value as AppSettings['searchBackend']['engine']; })}>
                    <option value="gemini-grounding">Gemini Google Search (recommended)</option>
                    <option value="tavily">Tavily</option>
                    <option value="serper">Serper</option>
                    <option value="brave">Brave</option>
                    <option value="duckduckgo">DuckDuckGo</option>
                  </Select>
                </Row>
              </Card>
              <p className="mt-3 px-1 text-[13px] text-slate-500 dark:text-slate-400">Search API keys are added by the site owner as server environment variables (TAVILY_API_KEY, SERPER_API_KEY, BRAVE_SEARCH_API_KEY).</p>
            </Section>
          )}

          {section === 'tools' && (
            <>
              <Section title="Built-in tools" description="Tools the AI can use on its own while answering. Turn off any you do not want.">
                <Card>
                  {BUILTIN_TOOLS.map((t) => (
                    <Row key={t.id} label={t.name} description={TOOL_HELP[t.id] ?? t.description}>
                      <Toggle label={t.name} checked={enabledTools.includes(t.id)} onChange={(v) => set((d) => { d.enabledBuiltinTools = v ? [...new Set([...d.enabledBuiltinTools, t.id])] : d.enabledBuiltinTools.filter((x) => x !== t.id); })} />
                    </Row>
                  ))}
                </Card>
              </Section>
              <Section
                title="Your own tools (webhooks)"
                description="Connect your own server or API. The AI can call it as a tool and use the reply."
                action={
                  <Button onClick={() => set((d) => { d.customTools.push({ id: `tool_${Date.now().toString(36)}`, name: 'my_tool', description: 'What this tool does', endpointUrl: 'https://', method: 'POST', headersJson: '', parametersSchemaJson: '{"type":"object","properties":{"query":{"type":"string"}}}', enabled: true }); })}>
                    <Plus className="h-4 w-4" /> Add tool
                  </Button>
                }
              >
                {draft.customTools.length === 0 ? (
                  <Card className="px-5 py-8 text-center text-[14.5px] text-slate-500 dark:text-slate-400">No custom tools yet. Example servers (Node.js and Python) are in the project’s <code className="font-mono">examples/</code> folder.</Card>
                ) : (
                  <div className="space-y-4">
                    {draft.customTools.map((t: CustomWebhookTool, i) => (
                      <Card key={t.id}>
                        <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
                          <h3 className="truncate font-mono text-[15px] text-slate-900 dark:text-slate-50">{t.name}</h3>
                          <div className="flex items-center gap-2">
                            <Toggle label={`Enable ${t.name}`} checked={t.enabled} onChange={(v) => set((d) => { d.customTools[i].enabled = v; })} />
                            <Button variant="danger" aria-label="Delete tool" onClick={() => set((d) => { d.customTools.splice(i, 1); })}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        </div>
                        <div className="mt-2">
                          <Row stacked label="Name (letters, numbers, underscore)"><TextInput value={t.name} onChange={(e) => set((d) => { d.customTools[i].name = e.target.value.replace(/[^a-zA-Z0-9_]/g, '_'); })} /></Row>
                          <Row stacked label="What it does (the AI reads this)"><TextInput value={t.description} onChange={(e) => set((d) => { d.customTools[i].description = e.target.value; })} /></Row>
                          <Row stacked label="Endpoint URL (must be public https)"><TextInput value={t.endpointUrl} onChange={(e) => set((d) => { d.customTools[i].endpointUrl = e.target.value; })} /></Row>
                          <Row stacked label="Method">
                            <Select value={t.method} onChange={(e) => set((d) => { d.customTools[i].method = e.target.value as 'POST' | 'GET'; })}><option>POST</option><option>GET</option></Select>
                          </Row>
                          <Row stacked label="Headers (JSON, optional)" description='Example: {"Authorization":"Bearer …"}'><TextArea rows={2} value={t.headersJson ?? ''} onChange={(e) => set((d) => { d.customTools[i].headersJson = e.target.value; })} /></Row>
                          <Row stacked label="Inputs (JSON schema)"><TextArea rows={4} className="font-mono text-[13px]" value={t.parametersSchemaJson} onChange={(e) => set((d) => { d.customTools[i].parametersSchemaJson = e.target.value; })} /></Row>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </Section>
            </>
          )}

          {section === 'behavior' && (
            <Section title="Behavior" description="How careful and how talkative the AI is.">
              <Card>
                <Row label="Strict verification" description="The AI double-checks code and numbers before presenting them, and says plainly what it could and could not test."><Toggle label="Strict verification" checked={draft.guardrails.strictVerification} onChange={(v) => set((d) => { d.guardrails.strictVerification = v; })} /></Row>
                <Row label="Warn me when we drift off course" description="If a plan looks wrong, the AI says so and suggests a better way instead of just going along."><Toggle label="Self-correction warnings" checked={draft.guardrails.selfCorrectionWarnings} onChange={(v) => set((d) => { d.guardrails.selfCorrectionWarnings = v; })} /></Row>
                <Row label="Reply language" description="Auto follows the language you write in.">
                  <Select value={draft.guardrails.languagePreference} onChange={(e) => set((d) => { d.guardrails.languagePreference = e.target.value as 'auto' | 'bn' | 'en'; })}>
                    <option value="auto">Auto</option><option value="bn">বাংলা</option><option value="en">English</option>
                  </Select>
                </Row>
                <Row stacked label="Your own instructions" description="Added to every chat. Example: “Explain step by step and keep answers short.”">
                  <TextArea rows={6} value={draft.guardrails.customSystemPrompt} onChange={(e) => set((d) => { d.guardrails.customSystemPrompt = e.target.value; })} />
                </Row>
              </Card>
            </Section>
          )}

          {section === 'account' && (
            <Section title="Account & data" description="Where your things are kept.">
              <Card>
                <Row label="Signed in as" description={userEmail || 'Local mode'}><span className="text-[14.5px] text-slate-700 dark:text-slate-200">{userName}</span></Row>
                <Row label="Storage" description="Chats, projects, artifacts and these settings are saved privately in your own space in the cloud database. Nobody else can read them."><Badge tone="good">Supabase · private</Badge></Row>
                <Row label="Daily limit" description="Each account can get 50 successful answers per day. Failed attempts do not count."><Badge>50 / day</Badge></Row>
                <Row label="Deleting a chat" description="Removes it, and its artifacts, from the cloud permanently."><Check className="h-5 w-5 text-emerald-500" /></Row>
              </Card>
            </Section>
          )}

          {section === 'guide' && <GuideSection />}
        </div>
      </div>

      {(dirty || notice) && (
        <div className="pai-fade fixed inset-x-0 bottom-4 z-30 mx-auto flex w-[min(92%,520px)] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xl dark:border-slate-600 dark:bg-slate-800">
          <span className={`text-[14.5px] ${notice && !notice.ok ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>{notice ? notice.text : 'You have unsaved changes'}</span>
          {dirty && (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setDraft(structuredClone(settings))}>Discard</Button>
              <Button variant="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}

function GuideSection() {
  const items: Array<{ icon: typeof Search; title: string; body: string }> = [
    { icon: Search, title: 'Sidebar', body: 'Projects: groups of chats sharing instructions and notes. Agents: ready-made multi-step workflows and a tool tester. Code: a sandbox to run and check JS/TS. Artifacts: every file/page the AI created for you.' },
    { icon: Wrench, title: 'Composer controls (+)', body: 'Mode picks the style of work (Chat, Agent, Code, Canvas, Image, Video). Thinking sets how long the AI reasons (Minimal to Max). Tools switch abilities on or off for this chat.' },
    { icon: Shield, title: 'Your data', body: 'personal_ai_chats holds each conversation; personal_ai_projects your projects; personal_ai_artifacts the files made; personal_ai_settings this page; personal_ai_usage today’s answer count.' },
    { icon: Cpu, title: 'Where to change the code', body: 'Colours and fonts: src/index.css. Pages: src/components. Server routes: server/app.ts. Database: supabase/schema.sql. New tools: server/tools/registry.ts. See GUIDE.md in the project for the full map.' },
  ];
  return (
    <Section title="Guide" description="A quick map of how everything fits together.">
      <div className="space-y-3">
        {items.map((it) => (
          <Card key={it.title} className="flex gap-4 p-4 sm:p-5">
            <it.icon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h3 className="text-[15.5px] font-semibold text-slate-900 dark:text-slate-50">{it.title}</h3>
              <p className="mt-1 text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">{it.body}</p>
            </div>
          </Card>
        ))}
      </div>
    </Section>
  );
}
