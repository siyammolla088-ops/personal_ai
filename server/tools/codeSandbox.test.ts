import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAndRunCode } from './codeSandbox';

test('executes valid JavaScript with SAMPLE_INPUT and captures stdout', async () => {
  const res = await verifyAndRunCode({
    language: 'javascript',
    sampleInputJson: '{"price":250,"qty":3}',
    code: `
      const total = SAMPLE_INPUT.price * SAMPLE_INPUT.qty;
      console.log('computed total:', total);
      total;
    `,
  });
  assert.equal(res.ok, true);
  assert.equal(res.verifiedLevel, 'runtime-executed');
  assert.equal(res.returnValue, '750');
  assert.match(res.stdout[0], /computed total: 750/);
});

test('transpiles and verifies TypeScript code', async () => {
  const res = await verifyAndRunCode({
    language: 'typescript',
    code: `
      interface User { name: string; score: number; }
      const u: User = { name: 'Siyam', score: 98 };
      u.score + 2;
    `,
  });
  assert.equal(res.ok, true);
  assert.equal(res.returnValue, '100');
});

test('isolates sandbox from Node process/require access', async () => {
  const res = await verifyAndRunCode({
    language: 'javascript',
    code: `typeof process === 'undefined' && typeof require === 'undefined'`,
  });
  assert.equal(res.ok, true);
  assert.equal(res.returnValue, 'true');
});

test('reports static-only verification honestly for Python/GPU code', async () => {
  const res = await verifyAndRunCode({
    language: 'python',
    code: `import torch\ndef train_model(epochs=10):\n    device = "cuda" if torch.cuda.is_available() else "cpu"\n    return {"epochs": epochs, "device": device}`,
  });
  assert.equal(res.ok, true);
  assert.equal(res.verifiedLevel, 'syntax-only');
  assert.match(res.hardwareNote, /CPU-only/);
  assert.match(res.hardwareNote, /No GPU server/);
  assert.match(res.stdout.join('\n'), /No GPU\/CUDA server/);
});

test('catches unbalanced delimiters in Python static syntax check', async () => {
  const res = await verifyAndRunCode({
    language: 'python',
    code: `def broken(:\n    return 1`,
  });
  assert.equal(res.ok, false);
  assert.equal(res.verifiedLevel, 'syntax-only');
  assert.match(res.error ?? '', /Static syntax check failed/);
});


test('SECURITY: even a vm escape cannot read server secrets (empty env, locked-down child process)', async () => {
  process.env.PERSONAL_AI_TEST_SECRET = 'top-secret';
  const res = await verifyAndRunCode({
    language: 'javascript',
    code: `const p = Object.constructor('return process')(); JSON.stringify({ n: Object.keys(p.env).length, s: p.env.PERSONAL_AI_TEST_SECRET || null })`,
  });
  delete process.env.PERSONAL_AI_TEST_SECRET;
  assert.equal(res.ok, true);
  assert.equal(res.returnValue, '{"n":0,"s":null}');
});

test('SECURITY: infinite loops are stopped', async () => {
  const res = await verifyAndRunCode({ language: 'javascript', code: 'while (true) {}' });
  assert.equal(res.ok, false);
  assert.match(res.error ?? '', /timed out/i);
});
