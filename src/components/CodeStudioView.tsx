import { useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { api } from '../services/api';
import type { SandboxResult } from '../types';
import { Badge, Button, Card, PageShell, Section, Select, TextArea } from './ui';

interface CodeStudioViewProps {
  initialCode?: string;
  initialLanguage?: string;
}

const SAMPLE = `// Write JavaScript or TypeScript, then press Run & verify.
function fibonacci(n) {
  return n < 2 ? n : fibonacci(n - 1) + fibonacci(n - 2);
}
console.log(fibonacci(10));
fibonacci(15);`;

const LEVEL: Record<SandboxResult['verifiedLevel'], { text: string; tone: 'good' | 'warn' | 'bad' }> = {
  'runtime-executed': { text: 'Executed', tone: 'good' },
  'syntax-only': { text: 'Syntax checked only', tone: 'warn' },
  unsupported: { text: 'Not supported', tone: 'bad' },
};

export function CodeStudioView({ initialCode, initialLanguage }: CodeStudioViewProps) {
  const [code, setCode] = useState(initialCode || SAMPLE);
  const [language, setLanguage] = useState(initialLanguage || 'javascript');
  const [sample, setSample] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SandboxResult | null>(null);

  const run = async () => {
    setRunning(true);
    try {
      setResult(await api.verifySandbox({ code, language, sampleInputJson: sample || undefined }));
    } catch (e) {
      setResult({ ok: false, language, verifiedLevel: 'unsupported', stdout: [], error: e instanceof Error ? e.message : 'Sandbox request failed', durationMs: 0, hardwareNote: '' });
    } finally {
      setRunning(false);
    }
  };

  return (
    <PageShell title="Code" subtitle="Run JavaScript and TypeScript safely in an isolated sandbox. Other languages are checked for syntax only." width="max-w-4xl">
      <Card>
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:px-5">
          <Select className="!w-auto" value={language} onChange={(e) => setLanguage(e.target.value)} aria-label="Language">
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
            <option value="python">Python (syntax only)</option>
            <option value="sql">SQL (syntax only)</option>
            <option value="json">JSON</option>
          </Select>
          <Button variant="primary" disabled={running || !code.trim()} onClick={run}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run & verify
          </Button>
        </div>
        <TextArea aria-label="Code" spellCheck={false} rows={14} value={code} onChange={(e) => setCode(e.target.value)} className="!rounded-none !border-0 bg-[#1F1E1D] font-mono text-[13.5px] leading-relaxed !text-slate-100 focus:!border-0" />
      </Card>

      <Section title="Sample input" description="Optional JSON available to your code as SAMPLE_INPUT.">
        <TextArea aria-label="Sample input JSON" rows={3} spellCheck={false} className="font-mono text-[13px]" placeholder='{"numbers":[1,2,3]}' value={sample} onChange={(e) => setSample(e.target.value)} />
      </Section>

      {result && (
        <Section title="Result">
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge tone={result.ok ? 'good' : 'bad'}>{result.ok ? 'Passed' : 'Failed'}</Badge>
              <Badge tone={LEVEL[result.verifiedLevel].tone}>{LEVEL[result.verifiedLevel].text}</Badge>
              <span className="text-[12.5px] text-slate-500">{result.durationMs} ms</span>
            </div>
            {result.stdout.length > 0 && <pre className="mb-3 overflow-auto rounded-xl bg-[#1F1E1D] p-3.5 text-[13px] leading-relaxed text-slate-100">{result.stdout.join('\n')}</pre>}
            {result.returnValue !== undefined && <p className="mb-2 text-[14px] text-slate-700 dark:text-slate-200"><span className="text-slate-500">Returned: </span><code className="font-mono">{result.returnValue}</code></p>}
            {result.error && <p className="rounded-xl bg-rose-500/10 p-3 font-mono text-[13px] text-rose-700 dark:text-rose-300">{result.error}</p>}
            {result.hardwareNote && <p className="mt-3 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">{result.hardwareNote}</p>}
          </Card>
        </Section>
      )}
    </PageShell>
  );
}
