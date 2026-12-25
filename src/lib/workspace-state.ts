// Remembered workspace layout: which book and document are open, where each editor was, the preview position and zoom,
// which panels are open and how wide. It lives in workspace.json in the app's config folder, never in the manuscript, so
// restoring it cannot change a manuscript or mark it unsaved. Every value is checked on load: a damaged or outdated file
// only costs the remembered position, never the manuscript.
export interface ViewState { anchor: number; head: number; top: number; }
export type ZoomValue = 'width' | 'page' | number;
export interface BookState {
  doc: string;                       // path of the active document, or "book.css"
  openTabs: string[];                // paths
  docs: Record<string, ViewState>;   // editor cursor, selection and scroll per document path
  preview: { doc: number; line: number } | null;
  zoom: ZoomValue;
  sidebar: boolean; previewOpen: boolean; previewMode: 'pages' | 'pdf';
  libraryWidth: number | null; previewWidth: number | null;
}
export interface WorkspaceState { version: 1; lastBook: string | null; books: Record<string, BookState>; }
export const EMPTY_STATE: WorkspaceState = { version: 1, lastBook: null, books: {} };

const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
export function sanitizeViewState(raw: unknown, docLength = Number.MAX_SAFE_INTEGER): ViewState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return { anchor: Math.floor(num(r.anchor, 0, docLength, 0)), head: Math.floor(num(r.head, 0, docLength, 0)), top: Math.floor(num(r.top, 0, 5_000_000, 0)) };
}
export function sanitizeBookState(raw: unknown, knownPaths: string[]): BookState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const known = new Set([...knownPaths, 'book.css']);
  const docs: Record<string, ViewState> = {};
  if (r.docs && typeof r.docs === 'object') for (const [p, v] of Object.entries(r.docs as object)) { const s = known.has(p) ? sanitizeViewState(v) : null; if (s) docs[p] = s; }
  const tabs = Array.isArray(r.openTabs) ? (r.openTabs as unknown[]).filter((p): p is string => typeof p === 'string' && known.has(p)) : [];
  const zoom = r.zoom === 'page' ? 'page' : typeof r.zoom === 'number' ? num(r.zoom, 25, 400, 100) : 'width';
  const pv = r.preview && typeof r.preview === 'object' ? (r.preview as Record<string, unknown>) : null;
  return {
    doc: typeof r.doc === 'string' && known.has(r.doc) ? r.doc : knownPaths[0] ?? 'book.css',
    openTabs: tabs, docs,
    preview: pv ? { doc: Math.floor(num(pv.doc, 0, knownPaths.length - 1, 0)), line: Math.floor(num(pv.line, 1, 1_000_000, 1)) } : null,
    zoom, sidebar: r.sidebar !== false, previewOpen: r.previewOpen !== false, previewMode: r.previewMode === 'pdf' ? 'pdf' : 'pages',
    libraryWidth: r.libraryWidth == null ? null : num(r.libraryWidth, 200, 360, 265), previewWidth: r.previewWidth == null ? null : num(r.previewWidth, 260, 4000, 600),
  };
}
export function sanitizeWorkspace(raw: unknown): WorkspaceState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_STATE, books: {} };
  const r = raw as Record<string, unknown>;
  const books: Record<string, unknown> = r.books && typeof r.books === 'object' ? (r.books as Record<string, unknown>) : {};
  return { version: 1, lastBook: typeof r.lastBook === 'string' && r.lastBook ? r.lastBook : null, books: books as Record<string, BookState> };
}
/** Moves remembered state from a renamed document's old path to its new one. */
export function renameDocState(state: BookState, from: string, to: string): BookState {
  if (from === to) return state;
  const docs = { ...state.docs }; if (docs[from]) { docs[to] = docs[from]; delete docs[from]; }
  return { ...state, docs, doc: state.doc === from ? to : state.doc, openTabs: state.openTabs.map((p) => (p === from ? to : p)) };
}
