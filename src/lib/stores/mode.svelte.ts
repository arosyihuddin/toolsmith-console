import { instancesApi, type ConsoleMode } from '$lib/api/instances';
import { readString } from '$lib/utils/storage';
import { toast } from './toast.svelte';
import { instanceRegistry } from './instances.svelte';

export type { ConsoleMode };

/** Where earlier console versions kept the mode, per instance, in the browser. */
const LEGACY_KEY = 'toolsmith-console-mode';

/**
 * Full: everything (agents, tools, projects, ...). Server: a view focused on
 * managing the machine (services, logs, ports, terminal, files).
 *
 * Kept in the console database on the instance itself, so it follows the
 * account to every browser and device; each instance has one owner, which
 * makes it per account and per instance.
 */
class ModeStore {
  get current(): ConsoleMode {
    return instanceRegistry.active?.consoleMode === 'server' ? 'server' : 'full';
  }

  get isServer(): boolean {
    return this.current === 'server';
  }

  async set(mode: ConsoleMode) {
    const id = instanceRegistry.activeId;
    if (!id || mode === this.current) return;
    const before = this.current;
    this.patch(id, mode);
    try {
      const { instance } = await instancesApi.setConsoleMode(id, mode);
      this.patch(id, instance.consoleMode ?? mode);
    } catch (error) {
      this.patch(id, before);
      toast.error('Mode console tidak bisa disimpan', error instanceof Error ? error.message : undefined);
    }
  }

  private patch(id: string, mode: ConsoleMode) {
    instanceRegistry.items = instanceRegistry.items.map((item) => (item.id === id ? { ...item, consoleMode: mode } : item));
  }

  /**
   * One-time move of a mode saved in this browser by an earlier version into
   * the database; afterwards the browser copy is removed.
   */
  async migrateLegacy() {
    let saved: Record<string, unknown>;
    try {
      saved = JSON.parse(readString(LEGACY_KEY) ?? 'null') as Record<string, unknown>;
    } catch {
      saved = {};
    }
    if (!saved || typeof saved !== 'object') return;
    for (const [id, mode] of Object.entries(saved)) {
      const item = instanceRegistry.items.find((i) => i.id === id);
      if (item && mode === 'server' && item.consoleMode !== 'server') {
        try {
          const { instance } = await instancesApi.setConsoleMode(id, 'server');
          this.patch(id, instance.consoleMode ?? 'server');
        } catch {
          return; // try again on the next load
        }
      }
    }
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* storage unavailable */ }
  }
}

export const consoleMode = new ModeStore();
