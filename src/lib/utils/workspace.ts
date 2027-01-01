export type PreviewKind = 'image' | 'pdf' | 'audio' | 'video';

const previewExtensions: Record<string, PreviewKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image', ico: 'image', svg: 'image', avif: 'image',
  pdf: 'pdf',
  mp3: 'audio', wav: 'audio', ogg: 'audio', m4a: 'audio', aac: 'audio', flac: 'audio',
  mp4: 'video', webm: 'video', mov: 'video', m4v: 'video', ogv: 'video',
};

export function previewKindFor(name: string): PreviewKind | null {
  const extension = name.split('.').at(-1)?.toLowerCase() ?? '';
  return previewExtensions[extension] ?? null;
}

export const isPreviewable = (name: string) => previewKindFor(name) !== null;

/** Relative paths are home-scoped; absolute paths address the filesystem root. */
export const joinPath = (base: string, name: string) => base === '.' ? name : base === '/' ? `/${name}` : `${base}/${name}`;
export const basename = (path: string) => path.split('/').filter(Boolean).at(-1) ?? path;
export const dirname = (path: string) => {
  if (path === '/') return '/';
  const parent = path.split('/').slice(0, -1).join('/');
  return parent || (path.startsWith('/') ? '/' : '.');
};
export const displayPath = (path: string) => path.startsWith('/') ? path : path === '.' ? '/home' : `/home/${path}`;
export const isHidden = (name: string) => name.startsWith('.');

/**
 * Where a project called `name` goes in the folder browsed on a runtime
 * (a listing from /api/folders): that folder itself when it already has the
 * name, otherwise a child of it, which the runtime creates if missing.
 * `projectId` is set when that folder is already registered.
 */
export function planProjectFolder(
  listing: { path: string; projectId: string | null; entries: { name: string; path: string; projectId: string | null }[] },
  name: string,
) {
  const safe = name.replace(/[\\/\x00-\x1f\x7f]/g, '-').trim();
  const folder = safe && safe !== '.' && safe !== '..' ? safe : 'project';
  const base = listing.path.replace(/[\\/]+$/, '');
  if (basename(base.replace(/\\/g, '/')) === folder)
    return { path: listing.path, root: listing.path, name: folder, create: false, exists: true, projectId: listing.projectId };
  const existing = listing.entries.find((item) => item.name === folder);
  const separator = listing.path.includes('\\') ? '\\' : '/';
  return {
    path: existing?.path ?? base + separator + folder,
    root: listing.path,
    name: folder,
    create: true,
    exists: !!existing,
    projectId: existing?.projectId ?? null,
  };
}
