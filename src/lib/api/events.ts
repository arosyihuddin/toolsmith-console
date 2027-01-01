import { runtimeUrl } from "./runtime-url";

/**
 * One shared EventSource for the whole app.
 *
 * Browsers cap concurrent connections per origin, and every page used to open
 * its own stream. Consumers now subscribe by event type; the connection is
 * created on the first subscription and closed with the last.
 */
type Handler = (event: MessageEvent) => void;
type ConnectionHandler = (connected: boolean) => void;

const handlers = new Map<string, Set<Handler>>();
const attached = new Set<string>();
const connectionHandlers = new Set<ConnectionHandler>();
let source: EventSource | null = null;
let subscribers = 0;
let connected = false;
let reconnectAttempt = 0;
let reconnectTimer: number | undefined;
/** Id the runtime gave the current connection (stream.ready), for watched topics. */
let currentStreamId: string | null = null;
const readyHandlers = new Set<(id: string | null) => void>();
function setStreamId(id: string | null) {
  if (currentStreamId === id) return;
  currentStreamId = id;
  readyHandlers.forEach((handler) => handler(id));
}

function notifyConnection(next: boolean) {
  if (!next) setStreamId(null);
  if (connected === next) return;
  connected = next;
  connectionHandlers.forEach((handler) => handler(connected));
}

function scheduleReconnect() {
  if (reconnectTimer !== undefined || subscribers === 0) return;
  const delay = Math.min(1000 * 2 ** reconnectAttempt, 30000);
  reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = undefined;
    if (subscribers > 0 && source?.readyState === EventSource.CLOSED) {
      source = null;
      attached.clear();
      attachSource();
    }
  }, delay);
}

function attachSource() {
  if (source || subscribers === 0 || typeof window === 'undefined') return;
  const current = new EventSource(runtimeUrl('/api/events'));
  source = current;
  setStreamId(null);
  current.addEventListener('stream.ready', (event) => {
    if (source !== current) return;
    try { setStreamId((JSON.parse((event as MessageEvent).data) as { id: string }).id); } catch { /* keep polling */ }
  });
  current.onopen = () => {
    if (source !== current) return;
    reconnectAttempt = 0;
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    notifyConnection(true);
  };
  current.onerror = () => {
    if (source !== current) return;
    notifyConnection(false);
    // Native EventSource retries while CONNECTING; retry explicitly if it becomes CLOSED.
    if (current.readyState === EventSource.CLOSED) scheduleReconnect();
  };
  for (const type of handlers.keys()) {
    current.addEventListener(type, dispatcher(type));
    attached.add(type);
  }
}

function dispatcher(type: string): Handler {
  return (event) => handlers.get(type)?.forEach((handler) => handler(event));
}

export function onServerEvent(type: string, handler: Handler): () => void {
  let set = handlers.get(type);
  if (!set) handlers.set(type, (set = new Set()));
  set.add(handler);
  subscribers += 1;
  attachSource();

  if (!attached.has(type)) {
    source?.addEventListener(type, dispatcher(type));
    attached.add(type);
  }

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    handlers.get(type)?.delete(handler);
    subscribers -= 1;
    if (subscribers === 0) {
      source?.close();
      source = null;
      attached.clear();
      handlers.clear();
      notifyConnection(false);
      clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };
}

/** Subscribe to several event types with one handler. Returns a single cleanup. */
export function onServerEvents(types: string[], handler: Handler): () => void {
  const cleanups = types.map((type) => onServerEvent(type, handler));
  return () => cleanups.forEach((cleanup) => cleanup());
}

/** Called when the shared stream opens or recovers after a network interruption. */
export function onServerConnection(handler: ConnectionHandler): () => void {
  connectionHandlers.add(handler);
  handler(connected);
  return () => connectionHandlers.delete(handler);
}

if (typeof window !== 'undefined') {
  const reconnectIfClosed = () => {
    if (subscribers > 0 && source?.readyState === EventSource.CLOSED) {
      source = null;
      attached.clear();
      attachSource();
    }
  };
  window.addEventListener('online', reconnectIfClosed);
  window.addEventListener('pageshow', reconnectIfClosed);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && subscribers > 0 && source?.readyState === EventSource.CLOSED) {
      source = null;
      attached.clear();
      attachSource();
    }
  });
  window.addEventListener('toolsmith-console:instance-change', () => {
    source?.close();
    source = null;
    attached.clear();
    notifyConnection(false);
    attachSource();
  });
}

/* -------------------------------------------------------------------------- */
/* Watched topics: live data for GET routes, pushed over the same stream.      */
/* -------------------------------------------------------------------------- */

/**
 * A topic is a GET path that used to be polled (e.g. /api/server/overview).
 * The runtime collects it only while someone watches and pushes it as a
 * `watch.data` event when it changes. Runtimes or proxies without topic
 * support fall back to polling `fallback` every `every` ms.
 */
export interface WatchOptions<T> {
  onData: (data: T) => void;
  onError?: (error: { status: number; message: string }) => void;
  /** Used when the runtime cannot push this topic. */
  fallback: () => Promise<T>;
  every: number;
}

interface Watch {
  topic: string;
  options: WatchOptions<unknown>;
  timer?: number;
  receivedPush: boolean;
}

const watches = new Set<Watch>();
/** null: not known yet for this connection. */
let pushSupported: boolean | null = null;
let readyTimer: number | undefined;
let syncQueued = false;
let streamCleanup: (() => void) | null = null;

/** Same canonical form as the runtime: path plus sorted query. */
export function canonicalTopic(topic: string): string {
  const url = new URL(topic, 'http://runtime.local');
  url.searchParams.sort();
  const query = url.searchParams.toString();
  return url.pathname + (query ? '?' + query : '');
}
/**
 * Older Go runtimes briefly emitted watch.data without its topic. It is safe
 * to infer the target only when exactly one topic is currently subscribed;
 * with multiple topics the caller must fall back to polling instead of
 * delivering one payload to the wrong page.
 */
export function shouldPollUntilFirstPush(receivedPush: boolean): boolean {
  return !receivedPush;
}

export function resolveWatchTopic(payloadTopic: unknown, watchedTopics: string[]): string | null {
  if (typeof payloadTopic === 'string' && payloadTopic.trim()) {
    const topic = canonicalTopic(payloadTopic);
    return watchedTopics.includes(topic) ? topic : null;
  }
  return watchedTopics.length === 1 ? watchedTopics[0] : null;
}

function startPolling(watch: Watch) {
  if (watch.timer !== undefined) return;
  const run = async () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    try { watch.options.onData(await watch.options.fallback()); }
    catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      watch.options.onError?.({ status, message: error instanceof Error ? error.message : String(error) });
    }
  };
  void run();
  watch.timer = window.setInterval(run, watch.options.every);
}

function stopPolling(watch: Watch) {
  if (watch.timer === undefined) return;
  clearInterval(watch.timer);
  watch.timer = undefined;
}

function usePolling(reason?: string) {
  if (reason && pushSupported !== false) {
    console.warn(`[events] ${reason}; using GET fallback for watched topics`);
  }
  pushSupported = false;
  watches.forEach(startPolling);
}

function queueSync() {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(async () => {
    syncQueued = false;
    const id = currentStreamId;
    if (!id || pushSupported === false) { if (!watches.size) detach(); return; }
    const topics = [...new Set([...watches].map((w) => w.topic))];
    try {
      const response = await fetch(runtimeUrl('/api/events/watch'), {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ stream: id, topics }),
      });
      if (id !== currentStreamId) return;
      if (response.ok) {
        pushSupported = true;
        // Keep the GET fallback active until each topic has actually delivered
        // one watch.data frame. A successful registration alone is not proof
        // that the initial snapshot reached this browser stream.
        watches.forEach((watch) => {
          if (shouldPollUntilFirstPush(watch.receivedPush)) startPolling(watch);
          else stopPolling(watch);
        });
      } else {
        // Surface the exact unsupported-route response; GET fallback remains active.
        usePolling(`POST /api/events/watch returned HTTP ${response.status}`);
      }
    } catch (error) {
      if (id === currentStreamId) {
        usePolling(`POST /api/events/watch failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      if (!watches.size) detach();
    }
  });
}

function onReady(id: string | null) {
  clearTimeout(readyTimer);
  readyTimer = undefined;
  if (id) {
    pushSupported = null;
    queueSync();
  }
}

function attachWatchStream() {
  if (streamCleanup) return;
  const offData = onServerEvent('watch.data', (event) => {
    let payload: { topic: string; data?: unknown; error?: { status: number; data?: { error?: string } } };
    try { payload = JSON.parse(event.data); } catch { return; }
    const watchedTopics = [...new Set([...watches].map((watch) => watch.topic))];
    const topic = resolveWatchTopic(payload.topic, watchedTopics);
    if (!topic) {
      // A topic-less frame with multiple active subscriptions is ambiguous.
      // Keep every page working through its existing GET fallback.
      if (payload.topic === undefined || payload.topic === null || payload.topic === '') usePolling();
      return;
    }
    for (const watch of watches) {
      if (watch.topic !== topic) continue;
      watch.receivedPush = true;
      stopPolling(watch);
      if (payload.error) watch.options.onError?.({ status: payload.error.status, message: payload.error.data?.error ?? `Request failed (${payload.error.status})` });
      else watch.options.onData(payload.data);
    }
  });
  readyHandlers.add(onReady);
  const offConnection = onServerConnection((open) => {
    // Runtimes without topic support never send stream.ready.
    clearTimeout(readyTimer);
    readyTimer = open && !currentStreamId ? window.setTimeout(() => { if (!currentStreamId) usePolling(); }, 4000) : undefined;
  });
  streamCleanup = () => { offData(); offConnection(); readyHandlers.delete(onReady); clearTimeout(readyTimer); readyTimer = undefined; };
}

function detach() {
  if (watches.size) return;
  streamCleanup?.();
  streamCleanup = null;
  pushSupported = null;
}

export function watchTopic<T>(topic: string, options: WatchOptions<T>): () => void {
  const watch: Watch = { topic: canonicalTopic(topic), options: options as WatchOptions<unknown>, receivedPush: false };
  watches.add(watch);
  // The shared EventSource can remain CONNECTING indefinitely when the browser
  // has exhausted its per-origin HTTP/1.1 connection slots (other Console tabs
  // may hold long-lived streams). Do not make the initial page render depend on
  // stream.ready or watch registration: fetch immediately, then retire polling
  // only after this topic has delivered its first actual push.
  startPolling(watch);
  attachWatchStream();
  if (pushSupported !== false) queueSync();
  return () => {
    stopPolling(watch);
    watches.delete(watch);
    // Tells the runtime to drop the topic; the last one also detaches.
    queueSync();
  };
}
