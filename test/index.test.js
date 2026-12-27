import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sum } from '../src/index.js';

test('sum adds two positive integers', () => {
  assert.equal(sum(1, 2), 3);
});

test('sum handles negative and zero operands', () => {
  assert.equal(sum(-1, 1), 0);
  assert.equal(sum(-5, -3), -8);
  assert.equal(sum(0, 0), 0);
});

test('sum handles floating point operands', () => {
  assert.equal(sum(0.1, 0.2), 0.30000000000000004);
  assert.equal(sum(1.5, -2.5), -1);
});
