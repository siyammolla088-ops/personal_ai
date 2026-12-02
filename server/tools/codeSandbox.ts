import { spawn, spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';

export interface SandboxExecutionResult {
  ok: boolean;
  language: string;
  verifiedLevel: 'runtime-executed' | 'syntax-only' | 'unsupported';
  stdout: string[];
  returnValue?: string;
  error?: string;
  durationMs: number;
  hardwareNote: string;
}

function checkBalancedDelimiters(code: string): string | null {
  const stack: string[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  let inSingle = false;
  let inDouble = false;
  let escaped = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;
    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push(pairs[ch]);
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const expected = stack.pop();
      if (expected !== ch) {
        return `Unbalanced delimiter "${ch}" at index ${i}`;
      }
    }
  }
  if (inSingle || inDouble) return 'Unterminated string literal';
  if (stack.length > 0) return `Unclosed delimiter: expected "${stack[stack.length - 1]}"`;
  return null;
}


/**
 * SECURITY NOTE
 * Node's `vm` module is NOT a security boundary (host built-ins passed into a context can be used to
 * reach the real `process`). So untrusted code never runs inside the main server process. It runs in a
 * separate, short-lived Node process that has:
 *   - an EMPTY environment (no API keys / secrets to steal),
 *   - Node's permission model enabled (`--permission`: no filesystem, no child processes, no workers),
 *   - a 128 MB heap cap and a hard kill timer.
 * Inside that child the code still runs in a `vm` context for a clean global scope.
 */
const CHILD_SOURCE = [
  "const vm = require('node:vm');",
  "let data = '';",
  "process.stdin.setEncoding('utf8');",
  "process.stdin.on('data', (c) => { data += c; });",
  "process.stdin.on('end', () => {",
  "  const req = JSON.parse(data);",
  "  const stdout = [];",
  "  const fmt = (v) => { if (v === undefined) return 'undefined'; if (typeof v === 'string') return v; try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); } };",
  "  const push = (p, args) => { if (stdout.length < 100) stdout.push((p ? p + ' ' : '') + args.map(fmt).join(' ')); };",
  "  const g = {",
  "    SAMPLE_INPUT: req.input, input: req.input,",
  "    console: { log: (...a) => push('', a), info: (...a) => push('[info]', a), warn: (...a) => push('[warn]', a), error: (...a) => push('[error]', a) },",
  "    JSON, Math, Date, Array, Object, String, Number, Boolean, Map, Set, RegExp, Promise, exports: {}, module: { exports: {} },",
  "  };",
  "  const ctx = vm.createContext(g, { codeGeneration: { strings: false, wasm: false } });",
  "  let out;",
  "  try {",
  "    const r = new vm.Script(req.code, { filename: 'sandbox-check.js' }).runInContext(ctx, { timeout: req.timeoutMs });",
  "    out = { ok: true, stdout, returnValue: r !== undefined ? fmt(r) : undefined };",
  "  } catch (e) {",
  "    out = { ok: false, stdout, error: e && e.message ? e.message : String(e) };",
  "  }",
  "  process.stdout.write(JSON.stringify(out));",
  "  process.exit(0);",
  "});",
].join('\n');

interface ChildResult {
  ok: boolean;
  stdout: string[];
  returnValue?: string;
  error?: string;
}

let permissionModelSupported: boolean | null = null;
function supportsPermissionModel(): boolean {
  if (permissionModelSupported === null) {
    try {
      const probe = spawnSync(process.execPath, ['--permission', '-e', '0'], { env: {}, timeout: 5000 });
      permissionModelSupported = probe.status === 0;
    } catch {
      permissionModelSupported = false;
    }
  }
  return permissionModelSupported;
}

function runInIsolatedChild(
  payload: { code: string; input: unknown; timeoutMs: number }
): Promise<ChildResult & { hardIsolation: boolean }> {
  const hardIsolation = supportsPermissionModel();
  const args = [...(hardIsolation ? ['--permission'] : []), '--max-old-space-size=128', '-e', CHILD_SOURCE];

  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    const finish = (r: ChildResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(killer);
      resolve({ ...r, hardIsolation });
    };

    const child = spawn(process.execPath, args, { env: {}, stdio: ['pipe', 'pipe', 'pipe'] });
    const killer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ ok: false, stdout: [], error: `Execution timed out after ${payload.timeoutMs}ms (process killed).` });
    }, payload.timeoutMs + 1500);

    child.stdout.on('data', (chunk: Buffer) => {
      if (out.length < 262144) out += chunk.toString('utf8');
    });
    child.on('error', (err) => finish({ ok: false, stdout: [], error: `Sandbox process failed to start: ${err.message}` }));
    child.on('close', () => {
      try {
        finish(JSON.parse(out) as ChildResult);
      } catch {
        finish({ ok: false, stdout: [], error: 'Sandbox produced no valid result (crashed or exceeded memory limit).' });
      }
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(payload));
  });
}

export async function verifyAndRunCode(params: {
  code: string;
  language?: string;
  sampleInputJson?: string;
  timeoutMs?: number;
}): Promise<SandboxExecutionResult> {
  const started = Date.now();
  const language = (params.language || 'javascript').toLowerCase().trim();
  const timeoutMs = Math.min(Math.max(params.timeoutMs ?? 1200, 100), 3000);
  const hardwareNote =
    'CPU-only isolated Node sandbox in a separate locked-down process (no GPU/CUDA, no filesystem, no child processes, empty environment, 128 MB cap).';

  if (!params.code.trim()) {
    return {
      ok: false,
      language,
      verifiedLevel: 'unsupported',
      stdout: [],
      error: 'Code input is empty.',
      durationMs: Date.now() - started,
      hardwareNote,
    };
  }

  let parsedInput: unknown = undefined;
  if (params.sampleInputJson && params.sampleInputJson.trim()) {
    try {
      parsedInput = JSON.parse(params.sampleInputJson);
    } catch (err) {
      return {
        ok: false,
        language,
        verifiedLevel: 'syntax-only',
        stdout: [],
        error: `Sample input JSON parse failed: ${err instanceof Error ? err.message : String(err)}`,
        durationMs: Date.now() - started,
        hardwareNote,
      };
    }
  }

  if (language === 'json') {
    try {
      const parsed = JSON.parse(params.code);
      return {
        ok: true,
        language: 'json',
        verifiedLevel: 'runtime-executed',
        stdout: [],
        returnValue: JSON.stringify(parsed, null, 2),
        durationMs: Date.now() - started,
        hardwareNote,
      };
    } catch (err) {
      return {
        ok: false,
        language: 'json',
        verifiedLevel: 'syntax-only',
        stdout: [],
        error: err instanceof Error ? err.message : 'Invalid JSON',
        durationMs: Date.now() - started,
        hardwareNote,
      };
    }
  }

  if (language === 'javascript' || language === 'js' || language === 'typescript' || language === 'ts') {
    let runnableCode = params.code;
    if (language === 'typescript' || language === 'ts') {
      try {
        // Built into Node 22.13+: no native binary needed (works on serverless hosts too).
        runnableCode = stripTypeScriptTypes(params.code, { mode: 'transform' });
      } catch (err) {
        return {
          ok: false,
          language,
          verifiedLevel: 'syntax-only',
          stdout: [],
          error: `TypeScript syntax error: ${err instanceof Error ? err.message : String(err)}`,
          durationMs: Date.now() - started,
          hardwareNote,
        };
      }
    }

    const child = await runInIsolatedChild({ code: runnableCode, input: parsedInput, timeoutMs });
    const note = child.hardIsolation
      ? hardwareNote
      : `${hardwareNote} (Reduced isolation: this Node version lacks --permission; secrets are still withheld via an empty environment.)`;
    return {
      ok: child.ok,
      language,
      verifiedLevel: 'runtime-executed',
      stdout: child.stdout ?? [],
      returnValue: child.returnValue,
      error: child.error,
      durationMs: Date.now() - started,
      hardwareNote: note,
    };
  }

  // Static syntax/delimiter check for Python, SQL, Bash, etc.
  const usesGpuKeywords = /\b(torch|cuda|tensorflow|jax|cupy|triton|nvidia)\b/i.test(params.code);
  const delimiterIssue = checkBalancedDelimiters(params.code);
  if (delimiterIssue) {
    return {
      ok: false,
      language,
      verifiedLevel: 'syntax-only',
      stdout: [],
      error: `Static syntax check failed: ${delimiterIssue}`,
      durationMs: Date.now() - started,
      hardwareNote: `${hardwareNote} No GPU server is attached; connect a Python/GPU worker in Settings for full ${language} execution.`,
    };
  }

  return {
    ok: true,
    language,
    verifiedLevel: 'syntax-only',
    stdout: [
      `Static delimiter & structural syntax check passed for ${language}.`,
      usesGpuKeywords
        ? `No GPU/CUDA server is available in this sandbox — PyTorch/GPU tensor execution could not run live; only syntax & structure were verified.`
        : `Runtime execution for ${language} is not attached in this lightweight Node sandbox (syntax verified only).`,
    ],
    durationMs: Date.now() - started,
    hardwareNote: `${hardwareNote} No GPU server or Python runtime is attached. To run ${language} or GPU workloads live, connect your Python FastAPI GPU worker in Settings -> AI Providers & Servers.`,
  };
}
