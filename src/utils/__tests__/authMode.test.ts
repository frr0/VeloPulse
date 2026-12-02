import { describe, expect, it } from 'vitest';
import { splitAuthMode } from '../authMode';

describe('splitAuthMode', () => {
  it('leaves a URL without mode untouched', () => {
    expect(splitAuthMode('https://app.veloberg.cc/')).toEqual({ mode: null, url: null });
  });

  it('reads signin and signup and removes the parameter', () => {
    expect(splitAuthMode('https://app.veloberg.cc/?mode=signin')).toEqual({ mode: 'signin', url: '/' });
    expect(splitAuthMode('https://app.veloberg.cc/?mode=signup')).toEqual({ mode: 'signup', url: '/' });
  });

  it('keeps the other parameters and the hash', () => {
    expect(splitAuthMode('https://app.veloberg.cc/?lang=it&mode=signup&code=abc#x')).toEqual({
      mode: 'signup',
      url: '/?lang=it&code=abc#x',
    });
  });

  it('reads the password reset link', () => {
    expect(splitAuthMode('https://app.veloberg.cc/?mode=reset-password&code=abc')).toEqual({
      mode: 'reset',
      url: '/?code=abc',
    });
  });

  it('removes an unknown value without using it', () => {
    expect(splitAuthMode('https://app.veloberg.cc/?mode=admin')).toEqual({ mode: null, url: '/' });
  });
});
