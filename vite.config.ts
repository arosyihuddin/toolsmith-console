import { sveltekit } from '@sveltejs/kit/vite';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// The console's own version, shown in the account menu.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

const bunPlatformUpgradeFix: Plugin = {
  name: 'toolsmith-console-bun-platform-upgrade-fix',
  apply: 'serve',
  enforce: 'post',
  transform(code, id, options) {
    if (
      !options?.ssr ||
      !id.split('?')[0].endsWith('/@sveltejs/kit/src/runtime/server/respond.js') ||
      code.includes('state.emulator.platform({ request: event.request,')
    ) {
      return;
    }

    return code.replaceAll(
      'state.emulator.platform({',
      'state.emulator.platform({ request: event.request,',
    );
  },
};

export default defineConfig({
  plugins: [sveltekit(), bunPlatformUpgradeFix],
  define: { __CONSOLE_VERSION__: JSON.stringify(version) },
});
