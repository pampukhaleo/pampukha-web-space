import { describe, it, expect } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('обʼєднує класи', () => {
    expect(cn('a', 'b')).toBe('a b');
  });

  it('ігнорує falsy-значення', () => {
    expect(cn('a', false, undefined, null, '', 'b')).toBe('a b');
  });

  it('розвʼязує конфлікти tailwind на користь останнього', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
    expect(cn('text-sm', 'text-lg')).toBe('text-lg');
  });

  it('підтримує умовні обʼєкти', () => {
    expect(cn({ a: true, b: false })).toBe('a');
  });
});
