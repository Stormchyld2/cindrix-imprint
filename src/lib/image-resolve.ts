// Pictures in an existing manuscript folder are referenced relative to the Markdown file that uses them
// (`../art/pic.png`, `images/a%20b.png`). Imprint shows, exports and counts them by their folder-relative path,
// so each document is normalised in memory before rendering. The Markdown on disk is never rewritten by this.

/** `/` separators, no `./`, `..` resolved. Returns null when the path would leave the folder. */
export function joinRelative(baseDir: string, ref: string): string | null {
  const parts: string[] = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const seg of ref.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(seg);
  }
  return parts.join('/');
}

export function isLocalRef(ref: string): boolean {
  return !!ref && !/^[a-z][a-z0-9+.-]*:/i.test(ref) && !ref.startsWith('//') && !ref.startsWith('#');
}

/** Spaces and parentheses cannot appear in `![](…)` paths, so they travel as %20 %28 %29; `decodePath` undoes that. */
export function encodePath(p: string): string { return p.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29'); }
export function decodePath(p: string): string { try { return decodeURIComponent(p); } catch { return p; } }
function decode(ref: string): string {
  const clean = ref.replace(/[?#].*$/, '').replace(/\\/g, '/');
  try { return decodeURIComponent(clean); } catch { return clean; }
}

/** The folder-relative path of the picture a document refers to, or null when it is not in `index`. */
export function resolveImageRef(docPath: string, ref: string, index: ReadonlySet<string>): string | null {
  if (!isLocalRef(ref)) return null;
  const dir = docPath.includes('/') ? docPath.slice(0, docPath.lastIndexOf('/')) : '';
  const clean = decode(ref);
  const lower = new Map<string, string>();
  const find = (p: string | null) => {
    if (p === null) return null;
    if (index.has(p)) return p;
    if (!lower.size) for (const k of index) lower.set(k.toLowerCase(), k); // Windows file names ignore case
    return lower.get(p.toLowerCase()) ?? null;
  };
  return find(joinRelative(dir, clean)) ?? find(joinRelative('', clean.replace(/^(\.\.?\/)+/, ''))); // legacy: Imprint's root-relative artwork/x.png
}

/** Markdown with every picture reference that resolves rewritten to its folder-relative path. Unresolved references are left as written. */
export function normalizeDoc(markdown: string, docPath: string, index: ReadonlySet<string>): string {
  if (!index.size || !/!\[|<img/i.test(markdown)) return markdown;
  const fix = (ref: string) => { const r = resolveImageRef(docPath, ref, index); return r === null || r === ref ? ref : encodePath(r); };
  return markdown
    .replace(/(!\[[^\]]*\]\()(<[^>]*>|[^)\s]+)/g, (m, head: string, ref: string) => {
      const inner = ref.startsWith('<') ? ref.slice(1, -1) : ref;
      const f = fix(inner);
      return f === inner ? m : head + f;
    })
    .replace(/(\bsrc\s*=\s*)(["'])([^"']+)\2/g, (m, head: string, q: string, ref: string) => { const f = fix(ref); return f === ref ? m : `${head}${q}${f}${q}`; });
}

/** Every local picture reference in the Markdown, as written. */
export function localRefs(markdown: string): string[] {
  const found = new Set<string>();
  for (const m of markdown.matchAll(/!\[[^\]]*\]\(\s*(<[^>]*>|[^)\s]+)/g)) found.add(m[1].replace(/^<|>$/g, ''));
  for (const m of markdown.matchAll(/\bsrc\s*=\s*["']([^"']+)["']/g)) found.add(m[1]);
  return [...found].filter(isLocalRef);
}
