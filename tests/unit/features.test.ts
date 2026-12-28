import { describe, test, expect } from 'vitest';
import { NAV, MOBILE_NAV } from '@/lib/nav';
import {
  featureForHref, featureOffError, isHiddenFeature, normalizeHidden,
} from '@/lib/features';
import { INTRO_STEPS, introProgress } from '@/lib/intro';

describe('hidden features', () => {
  test('only the hideable keys are accepted, in a stable order', () => {
    expect(normalizeHidden(['projects', 'nope', 'mom', 'mom', 'expenses', 'cards', 'import', 'journey'])).toEqual([
      'expenses', 'mom', 'projects', 'cards', 'import', 'journey',
    ]);
    expect(normalizeHidden(undefined)).toEqual([]);
    expect(normalizeHidden('expenses')).toEqual([]);
  });

  test('a path maps to its screen, including nested project routes', () => {
    expect(featureForHref('/expenses')).toBe('expenses');
    expect(featureForHref('/expenses/')).toBe('expenses');
    expect(featureForHref('/mom')).toBe('mom');
    expect(featureForHref('/mom?project=1')).toBe('mom');
    expect(featureForHref('/projects/abc')).toBe('projects');
    expect(featureForHref('/projects/abc/print')).toBe('projects');
    expect(featureForHref('/cards')).toBe('cards');
    expect(featureForHref('/cards?project=1')).toBe('cards');
    expect(featureForHref('/import')).toBe('import');
    expect(featureForHref('/import/')).toBe('import');
    expect(featureForHref('/journey')).toBe('journey');
    expect(featureForHref('/links')).toBeNull();
    expect(featureForHref('/')).toBeNull();
    expect(featureForHref('/?jarvis=1')).toBeNull();
  });

  test('a hidden destination drops out of the nav and the phone bar', () => {
    const hidden = ['expenses', 'mom'];
    const visible = NAV.filter(n => {
      const f = featureForHref(n.href);
      return !f || !isHiddenFeature(hidden, f);
    }).map(n => n.href);
    expect(visible).not.toContain('/expenses');
    expect(visible).not.toContain('/mom');
    expect(visible).toContain('/links');
    expect(visible).toContain('/projects');
    const mobile = (MOBILE_NAV as readonly string[]);
    const phoneBar = visible
      .filter(h => mobile.includes(h))
      .sort((a, b) => mobile.indexOf(a) - mobile.indexOf(b));
    expect(phoneBar).toEqual(['/cards', '/notes', '/tasks']);
  });

  test('nothing hidden leaves the full nav', () => {
    const visible = NAV.filter(n => {
      const f = featureForHref(n.href);
      return !f || !isHiddenFeature([], f);
    }).map(n => n.href);
    expect(visible).toEqual(NAV.map(n => n.href));
  });

  test('a hidden screen drops its getting-started step and leaves the rest', () => {
    const all = introProgress({}, []);
    expect(all.remaining).toBe(INTRO_STEPS.length);
    const noMeeting = introProgress({}, [], ['mom']);
    expect(noMeeting.steps.some(s => s.id === 'meeting')).toBe(false);
    expect(noMeeting.steps.some(s => s.id === 'group')).toBe(true);
    expect(noMeeting.remaining).toBe(INTRO_STEPS.length - 1);
    const noGroup = introProgress({}, [], ['projects']);
    expect(noGroup.steps.some(s => s.id === 'group')).toBe(false);
    expect(noGroup.steps.some(s => s.id === 'link')).toBe(true);
  });

  test('the off-state names the screen', () => {
    expect(featureOffError('mom')).toContain('Meetings');
    expect(featureOffError('expenses')).toContain('Expenses');
    expect(featureOffError('cards')).toContain('Cards');
    expect(featureOffError('import')).toContain('Import');
    expect(featureOffError('journey')).toContain('My Journey');
  });

  test('a hidden import drops out of the desktop nav', () => {
    const hidden = ['import'];
    const visible = NAV.filter(n => {
      const f = featureForHref(n.href);
      return !f || !isHiddenFeature(hidden, f);
    }).map(n => n.href);
    expect(visible).not.toContain('/import');
    expect(visible).toContain('/links');
  });
});
