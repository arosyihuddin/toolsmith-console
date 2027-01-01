import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';

const page = await readFile(new URL('../src/pages/Skills.svelte', import.meta.url), 'utf8');

test('Skills page aborts stalled list and detail requests so queued fetches release their connection slot', () => {
  expect(page).toContain('const SKILLS_REQUEST_TIMEOUT_MS = 4_000');
  expect(page).toContain('setTimeout(() => controller.abort(), SKILLS_REQUEST_TIMEOUT_MS)');
  expect(page).toContain('request<T>(url, { signal: controller.signal })');
  expect(page).toContain('Waktu tunggu memuat daftar skill habis');
  expect(page).toContain('Waktu tunggu memuat detail skill habis');
});

test('Skills page renders an explicit retryable error instead of an empty state or permanent detail skeleton', () => {
  expect(page).toContain('{:else if error && !skills.length}');
  expect(page).toContain("title={t('Gagal memuat skill')}");
  expect(page).toContain('{:else if detailError}');
  expect(page).toContain('onclick={() => selected && void open(selected)}');
});
