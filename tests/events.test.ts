import { describe, expect, test } from 'bun:test';
import { canonicalTopic, resolveWatchTopic, shouldPollUntilFirstPush } from '../src/lib/api/events';

describe('dashboard watch topic routing', () => {
  test('keeps GET fallback until the first push arrives, then stops polling', () => {
    expect(shouldPollUntilFirstPush(false)).toBe(true);
    expect(shouldPollUntilFirstPush(true)).toBe(false);
  });

  test('matches the explicit canonical topic from Go watch.data', () => {
    const watched = [canonicalTopic('/api/server/overview?all=1'), canonicalTopic('/api/server/disk')];
    expect(resolveWatchTopic('/api/server/overview?all=1', watched)).toBe('/api/server/overview?all=1');
  });

  test('routes a legacy topic-less watch.data only when one topic is active', () => {
    expect(resolveWatchTopic(undefined, ['/api/server/overview'])).toBe('/api/server/overview');
    expect(resolveWatchTopic(null, ['/api/server/disk'])).toBe('/api/server/disk');
  });

  test('does not guess when a legacy payload has multiple possible topics', () => {
    expect(resolveWatchTopic(undefined, ['/api/server/overview', '/api/server/disk'])).toBeNull();
  });

  test('does not route an explicit topic that is not subscribed', () => {
    expect(resolveWatchTopic('/api/server/logs', ['/api/server/overview'])).toBeNull();
  });
});
