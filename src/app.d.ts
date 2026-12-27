import type { AdapterPlatform } from '@eslym/sveltekit-adapter-bun';

declare global {
  /** Toolsmith Console version from package.json, set by vite.config.ts. */
  const __CONSOLE_VERSION__: string;
  namespace App {
    interface Platform extends AdapterPlatform {}
  }
}

export {};
