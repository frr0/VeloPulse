import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../../../csp';

const root = resolve(__dirname, '../../..');

describe('Content Security Policy', () => {
  it('is the same in public/_headers and in csp.ts', () => {
    const headers = readFileSync(resolve(root, 'public/_headers'), 'utf8');
    const line = headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'));
    expect(line?.split('Content-Security-Policy:')[1].trim()).toBe(contentSecurityPolicy('header'));
  });

  it('never allows inline or evaluated scripts, on the web or in the phone apps', () => {
    for (const policy of [contentSecurityPolicy('header'), contentSecurityPolicy('meta')]) {
      const script = policy.split('; ').find((d) => d.startsWith('script-src'))!;
      expect(script).toBe("script-src 'self'");
      expect(policy).toContain("object-src 'none'");
    }
  });

  it('lets the phone apps reach the Worker API', () => {
    expect(contentSecurityPolicy('meta', 'https://api.example')).toContain('https://api.example');
    expect(contentSecurityPolicy('meta')).not.toContain('frame-ancestors');
  });
});
