import { afterEach, expect, it, vi } from 'vitest';
import { readTheme, saveTheme } from './theme';

afterEach(() => vi.unstubAllGlobals());

it.each(['light', 'dark', 'system'] as const)('restores the %s preference', (mode) => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: values.get.bind(values),
    setItem: values.set.bind(values),
  });
  saveTheme('dark');
  saveTheme(mode);
  expect(readTheme()).toBe(mode);
});

it.each([null, 'unrecognized'])('uses the system default for %s', (value) => {
  vi.stubGlobal('localStorage', { getItem: () => value });
  expect(readTheme()).toBe('system');
});

it('tolerates blocked browser storage', () => {
  const blocked = () => {
    throw new Error('Storage disabled');
  };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  expect(readTheme()).toBe('system');
  expect(() => saveTheme('light')).not.toThrow();
});
