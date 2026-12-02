import type { ThinkingTier, WorkspaceMode } from '../types';

export const WORKSPACE_MODES: Array<{
  id: WorkspaceMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { id: 'chat', label: 'Chat', shortLabel: 'Chat', description: 'Balanced reasoning and conversation' },
  { id: 'agent', label: 'Agent', shortLabel: 'Agent', description: 'Multi-step autonomous tool execution' },
  { id: 'code', label: 'Code & Verify', shortLabel: 'Code', description: 'Writes code and tests logic in sandbox' },
  { id: 'canvas', label: 'Canvas / Docs', shortLabel: 'Canvas', description: 'Builds live HTML/code/doc artifacts' },
  { id: 'image', label: 'Image Studio', shortLabel: 'Image', description: 'Generates images via Image model' },
  { id: 'video', label: 'Video Studio', shortLabel: 'Video', description: 'Generates video via Omni Flash' },
];

export const THINKING_TIERS: Array<{
  id: ThinkingTier;
  label: string;
  hint: string;
}> = [
  { id: 'minimal', label: 'Minimal', hint: 'Instant response (Flash Lite)' },
  { id: 'low', label: 'Low', hint: 'Fast lightweight checks' },
  { id: 'medium', label: 'Medium', hint: 'Balanced speed and reasoning' },
  { id: 'high', label: 'High', hint: 'Thorough analysis & planning' },
  { id: 'xhigh', label: 'Max', hint: 'Maximum deep reasoning (XHigh)' },
];

export const BUILTIN_TOOLS = [
  {
    id: 'web_search',
    name: 'Web Search',
    description: 'Live internet grounding via Gemini Search or Tavily/Serper/Brave.',
  },
  {
    id: 'code_sandbox',
    name: 'Code Sandbox',
    description: 'Runs JS/TS with dummy data and checks syntax for Python/SQL.',
  },
  {
    id: 'calculator',
    name: 'Calculator',
    description: 'Exact deterministic math parser for financial and scientific formulas.',
  },
  {
    id: 'weather',
    name: 'Weather',
    description: 'Real-time meteorological conditions via Open-Meteo.',
  },
  {
    id: 'url_reader',
    name: 'URL Reader',
    description: 'Reads public webpages safely to summarize docs or articles.',
  },
];

export const WORKFLOW_TEMPLATES = [
  {
    id: 'wf_code_audit',
    title: 'Code Architecture & Sandbox Verification',
    description:
      'Analyzes code for edge cases, warns on architectural flaws, and executes JS/TS tests in the isolated sandbox.',
    mode: 'code' as WorkspaceMode,
    thinkingTier: 'xhigh' as ThinkingTier,
    tools: ['code_sandbox', 'calculator'],
    prompt:
      'Review this algorithm for edge cases, verify it inside code_sandbox using realistic sample data, and produce a clean module artifact:\n\n',
  },
  {
    id: 'wf_web_research',
    title: 'Live Web Research & Source Synthesis',
    description:
      'Searches current sources on the internet, reads key URLs, and returns a cited engineering or market brief.',
    mode: 'agent' as WorkspaceMode,
    thinkingTier: 'high' as ThinkingTier,
    tools: ['web_search', 'url_reader', 'calculator'],
    prompt:
      'Research the latest updates on the following topic with live web sources and provide a structured comparison:\n\n',
  },
  {
    id: 'wf_docs_blueprint',
    title: 'Technical Documentation & System Spec',
    description:
      'Generates modular API specifications, database schemas, and markdown documentation inside the Artifact Canvas.',
    mode: 'canvas' as WorkspaceMode,
    thinkingTier: 'high' as ThinkingTier,
    tools: ['code_sandbox'],
    prompt:
      'Create a complete technical specification, folder structure, and API documentation artifact for:\n\n',
  },
  {
    id: 'wf_visual_concept',
    title: 'Visual Concept & Media Generation',
    description:
      'Routes directly to the configured image generation model for product visuals, UI concepts, or diagrams.',
    mode: 'image' as WorkspaceMode,
    thinkingTier: 'medium' as ThinkingTier,
    tools: [],
    prompt:
      'Clean architectural studio render of ',
  },
];

export const ARCHITECTURE_MAP = [
  {
    layer: 'AI Provider Router',
    file: 'server/providers/router.ts',
    description: 'Add new AI companies, authentication protocols, or custom self-hosted GPU endpoints here.',
  },
  {
    layer: 'Gemini SDK Client',
    file: 'server/providers/geminiClient.ts',
    description: 'Server-side @google/genai client, ThinkingLevel mapping, and model error handling.',
  },
  {
    layer: 'Tool & Webhook Registry',
    file: 'server/tools/registry.ts',
    description: 'Register new FunctionDeclarations and backend tools alongside custom HTTP webhooks.',
  },
  {
    layer: 'Isolated Code Sandbox',
    file: 'server/tools/codeSandbox.ts',
    description: 'Node VM sandbox for JS/TS runtime verification and static syntax checks.',
  },
  {
    layer: 'Database Adapter (Local / Supabase / AWS)',
    file: 'server/storage/StorageAdapter.ts',
    description: 'Swap LocalJsonAdapter or SupabaseRestAdapter for AWS RDS / Postgres without touching UI.',
  },
  {
    layer: 'Supabase SQL Schema',
    file: 'supabase/schema.sql',
    description: 'PostgreSQL table definitions ready to run in Supabase SQL Editor.',
  },
  {
    layer: 'External Worker Templates',
    file: 'examples/node-tool-server.ts & examples/python-tool-server.py',
    description: 'Starter Node.js Express and Python FastAPI servers for GPU inference and custom tools.',
  },
  {
    layer: 'Prompt Box & Dashboard UI',
    file: 'src/components/PromptBox.tsx & src/components/SettingsDashboard.tsx',
    description: 'Customize bottom composer controls, modes, thinking tiers, and Settings tabs.',
  },
];

export const KEYBOARD_SHORTCUTS = [
  { keys: 'Ctrl / Cmd + K', action: 'Open quick search & command palette' },
  { keys: 'Alt + N', action: 'Start a new conversation' },
  { keys: 'Ctrl / Cmd + \\', action: 'Toggle left sidebar' },
  { keys: 'Ctrl / Cmd + ,', action: 'Open Settings & Providers dashboard' },
  { keys: 'Enter', action: 'Send prompt' },
  { keys: 'Shift + Enter', action: 'Insert new line in Prompt Box' },
];
