import { describe, expect, test } from 'vitest';
import { NAV } from '@/lib/nav';
import { routeTitle } from '@/lib/routeTitle';

describe('route title', () => {
  test('each nav screen keeps its name, including a nested path', () => {
    for (const item of NAV) {
      expect(routeTitle(item.href)).toBe(item.title);
      expect(routeTitle(`${item.href}/more`)).toBe(item.title);
    }
  });

  test('home has no title, and the screens outside the nav are named', () => {
    expect(routeTitle('/')).toBeNull();
    expect(routeTitle('/profile')).toBe('Profile');
    expect(routeTitle('/profile/settings')).toBe('Profile');
    expect(routeTitle('/search')).toBe('Search');
    expect(routeTitle('/admin/users')).toBe('Admin');
    expect(routeTitle('/no-such-page')).toBeNull();
  });
});
