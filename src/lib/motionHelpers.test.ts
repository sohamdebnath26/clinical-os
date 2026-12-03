import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAnimatedNumber,
  clampRatio,
  computeSemicircleKnobPosition
} from './motionHelpers';

test('formatAnimatedNumber formats integers, decimals, prefixes, and compact k suffixes', () => {
  assert.equal(formatAnimatedNumber(72, { suffix: '%' }), '72%');
  assert.equal(
    formatAnimatedNumber(27400, { prefix: '₹', compactK: true }),
    '₹27.4k'
  );
  assert.equal(
    formatAnimatedNumber(9000, { prefix: '₹', compactK: true }),
    '₹9.0k'
  );
  assert.equal(formatAnimatedNumber(850, { prefix: '₹', compactK: true }), '₹850');
});

test('clampRatio clamps values safely between 0 and 1', () => {
  assert.equal(clampRatio(50, 100), 0.5);
  assert.equal(clampRatio(140, 100), 1);
  assert.equal(clampRatio(-20, 100), 0);
  assert.equal(clampRatio(50, 0), 0);
});

test('computeSemicircleKnobPosition places knob on left, top, and right of semicircle', () => {
  const left = computeSemicircleKnobPosition(0, 100, 100, 50);
  assert.ok(Math.abs(left.x - 50) < 1e-6);
  assert.ok(Math.abs(left.y - 100) < 1e-6);

  const top = computeSemicircleKnobPosition(0.5, 100, 100, 50);
  assert.ok(Math.abs(top.x - 100) < 1e-6);
  assert.ok(Math.abs(top.y - 50) < 1e-6);

  const right = computeSemicircleKnobPosition(1, 100, 100, 50);
  assert.ok(Math.abs(right.x - 150) < 1e-6);
  assert.ok(Math.abs(right.y - 100) < 1e-6);
});
