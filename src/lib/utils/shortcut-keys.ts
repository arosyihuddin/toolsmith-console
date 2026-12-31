/** Keyboard shortcut strings in the format Toolsmith stores, e.g. "ctrl+shift+t". */

export const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'] as const;
export type Modifier = (typeof MODIFIERS)[number];

const ALIASES: Record<string, Modifier> = { ctrl: 'ctrl', control: 'ctrl', alt: 'alt', shift: 'shift', super: 'super', meta: 'super', win: 'super', cmd: 'super' };

const CODES: Record<string, string> = {
  Enter: 'enter', NumpadEnter: 'enter', Escape: 'escape', Tab: 'tab', Space: 'space', Backspace: 'backspace', Delete: 'delete',
  Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Minus: 'minus', Equal: 'equal', Comma: 'comma', Period: 'period', Slash: 'slash', Backslash: 'backslash',
  Semicolon: 'semicolon', Quote: 'apostrophe', BracketLeft: 'bracketleft', BracketRight: 'bracketright', Backquote: 'grave',
};

const LABELS: Record<string, string> = {
  ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', super: 'Super', enter: 'Enter', return: 'Enter', escape: 'Esc', esc: 'Esc',
  tab: 'Tab', space: 'Space', backspace: 'Backspace', delete: 'Delete', del: 'Delete', insert: 'Insert', home: 'Home', end: 'End',
  pageup: 'Page Up', pagedown: 'Page Down', up: '↑', down: '↓', left: '←', right: '→',
  minus: '-', equal: '=', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';', apostrophe: "'",
  bracketleft: '[', bracketright: ']', grave: '`',
};

export const keyLabel = (key: string) => LABELS[key] ?? (key.length === 1 || /^f\d+$/.test(key) ? key.toUpperCase() : key);

/** The stored key name for a key press, or null for modifiers and unsupported keys. */
export function keyName(event: { key: string; code: string }): string | null {
  // Letters follow the user's layout; everything else follows the physical key, so Shift+1 stays "1".
  if (/^[a-z]$/i.test(event.key)) return event.key.toLowerCase();
  const code = event.code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^(Digit|Numpad)\d$/.test(code)) return code.slice(-1);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code.toLowerCase();
  return Object.hasOwn(CODES, code) ? CODES[code]! : null;
}

export function modifierOf(event: { key: string; code: string }): Modifier | null {
  if (/^(Meta|OS)(Left|Right)$/.test(event.code) || ['Meta', 'Super', 'OS'].includes(event.key)) return 'super';
  if (event.key === 'Control') return 'ctrl';
  if (event.key === 'Alt') return 'alt';
  if (event.key === 'Shift') return 'shift';
  return null;
}

export function splitShortcut(value: string): { modifiers: Modifier[]; key: string } {
  const raw = value.trim().toLowerCase();
  // A trailing "++" means the "+" key itself.
  const parts = (raw.endsWith('++') ? [...raw.slice(0, -2).split('+'), '+'] : raw.split('+')).map((part) => part.trim()).filter(Boolean);
  const last = parts.at(-1);
  const key = last && !Object.hasOwn(ALIASES, last) ? parts.pop()! : '';
  return { modifiers: parts.flatMap((part) => (Object.hasOwn(ALIASES, part) ? [ALIASES[part]!] : [])), key };
}

export function joinShortcut(modifiers: Iterable<Modifier>, key: string): string {
  const wanted = new Set(modifiers);
  return [...MODIFIERS.filter((modifier) => wanted.has(modifier)), ...(key ? [key] : [])].join('+');
}
