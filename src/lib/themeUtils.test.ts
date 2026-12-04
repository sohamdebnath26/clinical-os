import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveInitialTheme, getNextTheme } from './themeUtils';

test('resolveInitialTheme honors explicit saved localStorage preference over system preference', () => {
  assert.equal(resolveInitialTheme('light', true), 'light');
  assert.equal(resolveInitialTheme('dark', false), 'dark');
});

test('resolveInitialTheme defaults to system prefers-color-scheme when no valid saved value exists', () => {
  assert.equal(resolveInitialTheme(null, true), 'dark');
  assert.equal(resolveInitialTheme(null, false), 'light');
  assert.equal(resolveInitialTheme(undefined, true), 'dark');
  assert.equal(resolveInitialTheme('invalid-value', false), 'light');
  assert.equal(resolveInitialTheme('', true), 'dark');
});

test('getNextTheme toggles cleanly between dark and light', () => {
  assert.equal(getNextTheme('dark'), 'light');
  assert.equal(getNextTheme('light'), 'dark');
});
