/**
 * Keys for a keyed `{#each}`. A runtime that reports the same id twice must not
 * take the whole page down with `each_key_duplicate`: repeats get a suffix.
 */
export function uniqueKeys<T>(items: readonly T[], keyOf: (item: T) => string): { key: string; item: T }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = keyOf(item);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: JSON.stringify([base, count]), item };
  });
}
