import { describe, expect, it } from 'vitest';
import { withoutParam } from '../urlParams';

describe('withoutParam', () => {
  it('drops the parameter and keeps the rest', () => {
    expect(withoutParam('https://app.veloberg.cc/?lang=en', 'lang')).toBe('/');
    expect(withoutParam('https://app.veloberg.cc/demo?lang=it&code=abc#x', 'lang')).toBe('/demo?code=abc#x');
  });

  it('returns null when the parameter is not there', () => {
    expect(withoutParam('https://app.veloberg.cc/?code=abc', 'lang')).toBeNull();
  });
});
