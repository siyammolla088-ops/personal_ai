import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMathExpression } from './calculator';

test('evaluates arithmetic, exponents, and parentheses accurately', () => {
  const res = evaluateMathExpression('(120 + 30) * 2 - 4^2');
  assert.equal(res.result, 284);
  assert.equal(res.formatted, '284');
});

test('supports built-in functions and constants', () => {
  const res = evaluateMathExpression('sqrt(144) + round(pi)');
  assert.equal(res.result, 15);
});

test('rejects division by zero and arbitrary code injection', () => {
  assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
  assert.throws(
    () => evaluateMathExpression('process.exit(1)'),
    /Invalid number|Unknown identifier|Unsupported/
  );
});
