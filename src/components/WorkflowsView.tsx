import { useState } from 'react';
import { ArrowRight, Loader2, Play } from 'lucide-react';
import { WORKFLOW_TEMPLATES } from '../constants/catalog';
import { api } from '../services/api';
import type { ThinkingTier, ToolExecutionStep, WorkspaceMode } from '../types';
import { Badge, Button, Card, PageShell, Row, Section, Select, TextInput } from './ui';

interface WorkflowsViewProps {
  onLaunchWorkflow: (opts: { mode: WorkspaceMode; thinkingTier: ThinkingTier; tools: string[]; prompt: string }) => void;
}

const PRESETS: Record<string, { label: string; sample: string; argKey: string }> = {
  calculator: { label: 'Calculator', sample: '(1450 * 0.18) + sqrt(256)', argKey: 'expression' },
  weather: { label: 'Weather', sample: 'Dhaka', argKey: 'location' },
  web_search: { label: 'Web search', sample: 'Node.js 22 LTS features', argKey: 'query' },
  url_reader: { label: 'URL reader', sample: 'https://example.com', argKey: 'url' },
};

export function WorkflowsView({ onLaunchWorkflow }: WorkflowsViewProps) {
  const [tool, setTool] = useState('calculator');
  const [input, setInput] = useState(PRESETS.calculator.sample);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ToolExecutionStep | null>(null);

  const run = async () => {
    setRunning(true);
    try {
      const res = await api.runTool(tool, { [PRESETS[tool].argKey]: input });
      setResult(res.step);
    } catch (e) {
      setResult({ id: 'err', toolName: tool, status: 'error', args: {}, outputSummary: e instanceof Error ? e.message : 'Failed', durationMs: 0 });
    } finally {
      setRunning(false);
    }
  };

  return (
    <PageShell title="Agents" subtitle="Ready-made multi-step workflows. Pick one, add your topic, and the AI plans, uses tools and checks its own work.">
      <Section title="Workflows">
        <div className="grid gap-4 sm:grid-cols-2">
          {WORKFLOW_TEMPLATES.map((wf) => (
            <Card key={wf.id} className="flex flex-col p-5">
              <h3 className="text-[16.5px] font-semibold leading-snug text-slate-900 dark:text-slate-50">{wf.title}</h3>
              <p className="mt-1.5 flex-1 text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">{wf.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{wf.mode}</Badge>
                <Badge>think: {wf.thinkingTier === 'xhigh' ? 'max' : wf.thinkingTier}</Badge>
                {wf.tools.map((t) => <Badge key={t}>{t.replace('_', ' ')}</Badge>)}
              </div>
              <Button variant="primary" className="mt-4 self-start" onClick={() => onLaunchWorkflow({ mode: wf.mode, thinkingTier: wf.thinkingTier, tools: wf.tools, prompt: wf.prompt })}>
                Use this workflow <ArrowRight className="h-4 w-4" />
              </Button>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="Try a tool" description="Run a single tool by hand to see exactly what the AI receives.">
        <Card>
          <Row stacked label="Tool">
            <Select value={tool} onChange={(e) => { setTool(e.target.value); setInput(PRESETS[e.target.value].sample); setResult(null); }}>
              {Object.entries(PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
            </Select>
          </Row>
          <Row stacked label="Input"><TextInput value={input} onChange={(e) => setInput(e.target.value)} /></Row>
          <div className="px-4 py-4 sm:px-5">
            <Button variant="primary" disabled={running || !input.trim()} onClick={run}>{running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run</Button>
          </div>
          {result && (
            <div className="border-t border-slate-200 px-4 py-4 dark:border-slate-700 sm:px-5">
              <div className="mb-2 flex items-center gap-2"><Badge tone={result.status === 'completed' ? 'good' : 'bad'}>{result.status}</Badge><span className="text-[12.5px] text-slate-500">{result.durationMs} ms</span></div>
              <p className="text-[14.5px] text-slate-800 dark:text-slate-100">{result.outputSummary}</p>
              {result.rawOutput && <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-[#1F1E1D] p-3.5 text-[12.5px] leading-relaxed text-slate-200">{result.rawOutput}</pre>}
            </div>
          )}
        </Card>
      </Section>
    </PageShell>
  );
}
