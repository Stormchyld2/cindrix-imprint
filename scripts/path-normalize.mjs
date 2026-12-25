// Rust's canonicalize emits Windows extended-length paths (\\?\C:\... and \\?\UNC\server\share\...).
// Browser and URL tooling expect ordinary drive or UNC paths. Extracted unchanged from render-book.mjs so it can be tested.
export function normalPath(p, platform = process.platform) {
  if (platform !== 'win32') return p;
  if (p.startsWith('\\\\?\\UNC\\')) return '\\\\' + p.slice(8);
  if (p.startsWith('\\\\?\\')) return p.slice(4);
  return p;
}
