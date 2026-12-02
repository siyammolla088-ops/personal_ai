import test from 'node:test';
import assert from 'node:assert/strict';
import { mapThinkingLevel } from './geminiClient';
import { validatePublicHttpUrl } from '../tools/urlReader';
import { ThinkingLevel } from '@google/genai';

test('maps ThinkingLevel safely per Gemini model family', () => {
  assert.equal(mapThinkingLevel('gemini-4-hydrogen', 'xhigh'), ThinkingLevel.XHIGH);
  assert.equal(mapThinkingLevel('gemini-4-neon', 'xhigh'), ThinkingLevel.XHIGH);
  assert.equal(mapThinkingLevel('gemini-4-carbon', 'xhigh'), ThinkingLevel.HIGH);
  assert.equal(mapThinkingLevel('gemini-4-hydrogen', 'minimal'), ThinkingLevel.LOW);
  assert.equal(mapThinkingLevel('gemini-3.1-flash-lite', 'minimal'), ThinkingLevel.MINIMAL);
});

test('blocks SSRF loopback and metadata URLs unless localhost explicitly allowed', () => {
  assert.throws(() => validatePublicHttpUrl('http://127.0.0.1:8080/v1', false), /blocked/);
  assert.throws(() => validatePublicHttpUrl('http://169.254.169.254/latest', true), /metadata/);
  assert.equal(
    validatePublicHttpUrl('http://localhost:11434/v1', true).hostname,
    'localhost'
  );
  assert.equal(
    validatePublicHttpUrl('https://api.openai.com/v1', false).hostname,
    'api.openai.com'
  );
});
