import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../src/pages/Tunnels.svelte', import.meta.url), 'utf8');

test('Tunnels page loads the initial REST snapshot without waiting for the SSE connection', () => {
  expect(page).toContain('tunnelsApi.list(),');
  expect(page).toContain('const [statusResult, tunnelsResult] = await Promise.allSettled([');
  expect(page).toContain('tunnels = tunnelsResult.value;');
  expect(page).toContain('// The initial REST snapshot owns the first render; SSE is only for subsequent updates.');
  expect(page).toContain('loading = false;');
  expect(page).toContain('checkingCloudflared = false;');
  expect(page).toContain("new EventSource(tunnelsApi.eventsUrl())");
});

test('Tunnels page displays initial request failures instead of leaving the list loading', () => {
  expect(page).toContain("errorMessage(tunnelsResult.reason, 'Unable to load tunnels')");
  expect(page).toContain("errorMessage(statusResult.reason, 'Unable to check cloudflared status')");
  expect(page).toContain('{#if error}');
  expect(page).toContain('role="alert"');
});
