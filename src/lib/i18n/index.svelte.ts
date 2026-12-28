/**
 * Two languages, Indonesian and English.
 *
 * The console text is written in either language. The dictionary holds
 * Indonesian/English pairs, so `t()` finds a string by whichever side it is
 * written in and returns the active language's version. A string with no entry
 * is shown as written. Values in a sentence are written as {name}:
 * t('{n} service', { n: 3 }).
 *
 * The choice is shared with the landing page and kept in localStorage; with no
 * choice, the browser language decides.
 */
import { DICTIONARY } from './dictionary';

export type Lang = 'id' | 'en';
export type LangPref = 'system' | Lang;

const KEY = 'toolsmith-lang';
/** The landing page's older key; read once so an earlier choice is kept. */
const LEGACY_KEY = 'toolsmith-landing-lang';

function browserLang(): Lang {
  if (typeof navigator === 'undefined') return 'id';
  const list = navigator.languages?.length ? navigator.languages : [navigator.language];
  return list.some((l) => /^(id|in)\b/i.test(l ?? '')) ? 'id' : 'en';
}

function readPref(): LangPref {
  try {
    const saved = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (saved === 'id' || saved === 'en' || saved === 'system') return saved;
  } catch {
    /* storage unavailable: follow the browser */
  }
  return 'system';
}

const toEn = new Map<string, string>();
const toId = new Map<string, string>();
for (const [id, en] of DICTIONARY) {
  if (!toEn.has(id)) toEn.set(id, en);
  if (!toId.has(en)) toId.set(en, id);
}

class I18n {
  pref = $state<LangPref>(typeof window === 'undefined' ? 'system' : readPref());
  lang = $derived<Lang>(this.pref === 'system' ? browserLang() : this.pref);

  setPref(pref: LangPref) {
    this.pref = pref;
    try {
      localStorage.setItem(KEY, pref);
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* the choice lasts for this tab only */
    }
  }
}

export const i18n = new I18n();

if (typeof document !== 'undefined') {
  $effect.root(() => {
    $effect(() => {
      document.documentElement.lang = i18n.lang;
    });
  });
}

function lookup(text: string, lang: Lang): string {
  const table = lang === 'en' ? toEn : toId;
  const hit = table.get(text);
  if (hit !== undefined) return hit;
  // Keep surrounding whitespace and a trailing colon or ellipsis out of the key.
  const m = /^(\s*)(.*?)([:…]?)(\s*)$/s.exec(text);
  if (m && (m[1] || m[3] || m[4])) {
    const core = table.get(m[2]!);
    if (core !== undefined) return m[1] + core + m[3] + m[4];
  }
  return text;
}

/** Translate a UI string to the active language; anything unknown passes through. */
export function t(text: string | null | undefined, values?: Record<string, unknown>): string {
  if (text === null || text === undefined || text === '') return text ?? '';
  let out = lookup(text, i18n.lang);
  if (values) out = out.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name] ?? '') : all));
  return out;
}

/** Locale for dates and numbers in the active language. */
export const locale = () => (i18n.lang === 'id' ? 'id-ID' : 'en-US');

/** Short duration such as "3d 4h" / "3h 4j", in the active language's units. */
export function shortDuration(totalSeconds: number): string {
  const u = i18n.lang === 'id' ? { s: 'd', m: 'm', h: 'j', d: 'h' } : { s: 's', m: 'm', h: 'h', d: 'd' };
  const seconds = Math.max(0, Math.floor(totalSeconds));
  if (seconds < 60) return `${seconds}${u.s}`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}${u.m}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}${u.h} ${minutes % 60}${u.m}`;
  return `${Math.floor(hours / 24)}${u.d} ${hours % 24}${u.h}`;
}
