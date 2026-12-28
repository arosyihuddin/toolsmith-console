/** Open the Settings dialog at a section from anywhere (handled by ProfileCard). */
export function openSettings(section: 'profile' | 'general' | 'editor' | 'instances' | 'sudo' | 'server' | 'about' = 'profile') {
  window.dispatchEvent(new CustomEvent('toolsmith-console:open-settings', { detail: section }));
}
