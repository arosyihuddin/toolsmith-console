import { describe, expect, test } from 'bun:test';
import { resolveRoute, routeInMode, routes } from '../src/lib/routes';

describe('install guide route', () => {
  test('registers a direct /install route in the full console navigation', () => {
    expect(resolveRoute('/install')).toBe('install');
    expect(routes.install.path).toBe('/install');
    expect(routeInMode('install', 'full')).toBe(true);
  });

  test('does not add the install guide to the server-only navigation mode', () => {
    expect(routeInMode('install', 'server')).toBe(false);
  });
});
