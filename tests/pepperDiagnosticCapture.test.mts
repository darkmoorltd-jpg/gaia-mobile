import { describe, expect, it } from 'vitest';
import { PEPPER_CAPTURE_VIEWS, PEPPER_REQUIRED_VIEWS } from '../src/config/pepperDiagnosticCapture';

describe('MZ-21.1 pepper capture matrix', () => {
  it('defines 18 uniquely namespaced views', () => {
    expect(PEPPER_CAPTURE_VIEWS).toHaveLength(18);
    expect(new Set(PEPPER_CAPTURE_VIEWS.map(v => v.tag)).size).toBe(18);
    expect(PEPPER_CAPTURE_VIEWS.every(v => v.tag.startsWith('pepper_'))).toBe(true);
  });
  it('keeps required views within the pepper namespace', () => {
    const known = new Set(PEPPER_CAPTURE_VIEWS.map(v => v.tag));
    Object.values(PEPPER_REQUIRED_VIEWS).flat().forEach(tag => expect(known.has(tag)).toBe(true));
  });
  it('includes fruit and lesion evidence separately', () => {
    expect(PEPPER_REQUIRED_VIEWS.fruit).toContain('pepper_calyx_attachment');
    expect(PEPPER_REQUIRED_VIEWS.fruit_flesh).toContain('pepper_fruit_cross_section');
  });
});
