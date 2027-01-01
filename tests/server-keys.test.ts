import { expect, test } from 'bun:test';
import { uniqueKeys } from '../src/features/server/keys';

test('repeated service ids still produce unique each keys', () => {
  const ids = ['systemd:system:●', 'systemd:system:●', 'systemd:system:●#1', 'docker:a'];
  const rows = uniqueKeys(ids, (id) => id);
  expect(rows.map((row) => row.item)).toEqual(ids);
  expect(new Set(rows.map((row) => row.key)).size).toBe(ids.length);
});
