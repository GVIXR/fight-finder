import { describe, expect, it } from 'vitest';
import { fmtAvailability, fmtDateTime, SKILL_LABEL } from './format';

describe('format helpers', () => {
  it('formats availability compactly and flexibly', () => {
    expect(fmtAvailability([{ day: 1, from: '18:00', to: '21:00' }])).toBe('Mon 18:00–21:00');
    expect(fmtAvailability([])).toBe('Flexible');
  });

  it('formats ISO datetimes', () => {
    expect(fmtDateTime('2026-12-25T14:30:00Z')).toContain('Dec');
  });

  it('maps skill levels', () => {
    expect(SKILL_LABEL['advanced']).toBe('Advanced');
  });
});