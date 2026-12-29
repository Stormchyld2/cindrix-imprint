<script lang="ts">
  import publicationTitles from '../templates/sample-series.json';
  import fixture from '../prototype/book.json';
  import title from '../prototype/manuscript/title.md?raw';
  import chapter from '../prototype/manuscript/chapter.md?raw';
  import reference from '../prototype/manuscript/reference.md?raw';
  import css from '../prototype/book.css?raw';

  import { Image as ImageIcon, RotateCw, LayoutDashboard, BookOpen, FolderOpen, Plus, LibraryBig, PanelLeft, PanelRight, Save, SaveAll, FileDown, RefreshCw, FileText, Layers, ChevronRight, FilePlus, FolderPlus, Pencil, ArrowUp, ArrowDown, Trash2, GripVertical, TriangleAlert, Settings } from 'lucide-svelte';
  import SourceEditor from './components/SourceEditor.svelte';
  import PdfViewer from './components/PdfViewer.svelte';
  import { renderDocument } from './lib/markdown-render';
  import { parseAttrs, updateImageInLine, locateImage, setImageAlt, setImagePath, IMAGE_RE, type ImageAttrs } from './lib/image-attrs';
  import { DEFAULT_STYLESHEET } from './lib/default-stylesheet';
  import { parseLayout, sectionClass, buildPreviewCss, chapterUnits, scopeBlocker, cacheKey, swapSides, type Layout, type SectionLayout } from './lib/layout';
  import { insertImage, moveImage, removeImage, imageMarkdown, blockEnd } from './lib/image-edit';
  import { PreviewScheduler, type ClickInfo, type PageAction, type Sel, type PreviewStatus } from './lib/preview-client';
  import { sanitizeBookState, sanitizeWorkspace, sanitizeArtworkPrefs, DEFAULT_ARTWORK_PREFS, type ArtworkPrefs, type ViewState, type BookState, type WorkspaceState } from './lib/workspace-state';
  import ArtworkLibrary, { type ArtItem, type Usage } from './components/ArtworkLibrary.svelte';
  import { tick, untrack } from 'svelte';
  import { onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import { normalizeDoc, decodePath, isLocalRef } from './lib/image-resolve';
  import { artworkRefs, mimeFor, toDataUrl, pdfFileName, describeOutcome, describePrint, type ExportOutcome } from './lib/pdf-export';
  import { buildDocx } from './lib/docx-export';
  import { BUILT_IN_PROFILES, DEFAULT_PRINT, parsePrintSettings, profileById, effectiveProfile, evaluate, readiness, type Finding, type PrintSettings, type PrinterProfile } from './lib/print-profiles';
  import { PAGE_SIZES } from './lib/layout';
  import { listen } from '@tauri-apps/api/event';
  import { detectEol, toEditorText, toDiskText, type Eol } from './lib/persistence';
  type Book = {schemaVersion:number;id:string;title:string;css:string;sections:{path:string;type:string;title?:string|null;columns?:1|2|null;start?:'page'|'continuous'|null}[];layout?:unknown;stylesheet?:unknown;print?:unknown};
  type Loaded = {book:Book; drafts:string[]; stylesheet:string; root:string; manifest:string};
  type SaveResult = {path:string;bytes:number};
  type Library = {root:string;books:{id:string;title:string;root:string;rel:string}[];warnings:string[];candidates:{root:string;rel:string;mdFiles:number}[];foldersScanned:number};
  type ScanImage = {src:string;resolved:string|null;status:'ok'|'missing'|'outside'|'remote'};
  type ScanFile = {path:string;bytes:number;title:string;words:number;headings:string[];images:ScanImage[];overlaps:string[]};
  type ScanReport = {root:string;native:boolean;suggestedTitle:string;files:ScanFile[];imageFiles:string[];unsupported:string[];skipped:string[];truncated:boolean};
  const rawSample = [title, chapter, reference];

  let book = $state<Book>(fixture as Book);
  let appSettings = $state<{libraryRoot?:string|null;stylesheetDir?:string|null;sharedArtworkDir?:string|null;defaultLayout?:unknown}>({});
  let layout = $derived<Layout>(parseLayout(book.layout ?? appSettings.defaultLayout));
  let print = $derived<PrintSettings>(parsePrintSettings(book.print));
  let printProfile = $derived<PrinterProfile>(effectiveProfile(profileById(print.profileId), print));
  /** Trim and side margins chosen for printing; digital distribution leaves the layout exactly as the Layout controls set it. */
  let printGeom = $derived(print.profileId === 'digital' ? null : { trimW: print.trimW, trimH: print.trimH, inside: print.inside, outside: print.outside });
  let sectionLayouts = $derived<SectionLayout[]>(book.sections.map(s => ({ type: s.type, columns: s.columns ?? undefined, start: s.start ?? undefined })));
  // What the editor holds (always "\n" line endings) and the baseline it is compared with to decide "dirty".
  let originals = $state(rawSample.map(toEditorText));
  let originalCss = $state(toEditorText(css));
  // What is on disk, byte for byte, as last read or written by this app (the save's "expected" text), and its line endings.
  let disk = $state<string[]>([...rawSample]);
  let diskCss = $state(css);
  let eols = $state<Eol[]>(rawSample.map(detectEol));
  let eolCss = $state<Eol>(detectEol(css));
  let library = $state<Library|null>(null);
  let libraryNote = $state('');
  let manifest = $state('');
  let manifestChanged = $state(false);
  let root = $state('');
  let busy = $state(false);
  let saving = $state(false);
  let message = $state('');
  let messageKind = $state<'info'|'ok'|'warn'|'error'>('info');
  let drafts = $state(rawSample.map(toEditorText));
  let stylesheet = $state(toEditorText(css));
  let selected = $state(0);
  let openTabs = $state<number[]>([0]);
  let session = $state(0);
  let conflicts = $state<string[]>([]); // manifest paths changed on disk while they also have unsaved edits here
  function say(text:string, kind:'info'|'ok'|'warn'|'error'='info') { message = text; messageKind = kind; }
  function selectDocument(index:number, reveal=true) {
    if(!openTabs.includes(index)) openTabs=[...openTabs,index];
    if(index===-1) tab='CSS'; else {
      selected=index;tab='Markdown';
      // Show the start of this document in the pages (the preview keeps rendering the whole publication and is not re-rendered for this).
      if(reveal) void tick().then(()=>{ if(view==='workspace'&&preview&&previewMode==='pages') void scheduler?.reveal({doc:index,line:1}); });
    }
  }
  function closeDocument(index:number) {
    if(openTabs.length===1)return;
    openTabs=openTabs.filter(i=>i!==index);
    if((tab==='CSS'?-1:selected)===index)selectDocument(openTabs[0]);
  }
  function documentDirty(index:number){return index===-1?stylesheet!==originalCss:drafts[index]!==originals[index];}
  function docPath(index:number){return index===-1?book.css:book.sections[index].path;}
  function docName(index:number){return index===-1?'book.css':(book.sections[index].title||book.sections[index].path.split('/').at(-1)!);}

  let tab = $state<'Markdown' | 'CSS'>('Markdown');
  let view = $state<'dashboard'|'workspace'|'publish'|'library'|'settings'|'artwork'>('dashboard');
  let sidebar = $state(true);
  let preview = $state(true);
  let pdfData = $state.raw<Uint8Array|null>(null);
  let dirtyDocs = $derived([...book.sections.map((_,i)=>i), -1].filter(i=>documentDirty(i)));
  let dirty = $derived(dirtyDocs.length>0);

  let creating = $state(false);
  let collectionMode = $state(false);
  let preset = $state('');
  let newTitle = $state('');
  let newAuthor = $state('');
  let newTemplate = $state('starter');
  let pageSize = $state('letter');
  let dialog = $state<null|{mode:'chapter'|'section'|'rename';title:string;kind:string;index:number;renameFile:boolean}>(null);
  let closeAsk = $state(false);
  let dragFrom = $state<number|null>(null);
  let dragOver = $state<number|null>(null);

  function adopt(result: Loaded) {
    const sameBook = result.book.id === currentBookId && result.root === root;
    if (!sameBook) { flushWorkspaceState(); scheduler?.reset(); previewPos = null; docStates = {}; }
    view = 'workspace'; book = result.book;
    disk = [...result.drafts]; diskCss = result.stylesheet; eols = result.drafts.map(detectEol); eolCss = detectEol(result.stylesheet);
    originals = result.drafts.map(toEditorText); drafts = [...originals];
    originalCss = toEditorText(result.stylesheet); stylesheet = originalCss;
    manifest = result.manifest; root = result.root; selected = 0; tab = 'Markdown'; openTabs=[0]; session++;
    conflicts = []; manifestChanged = false;
    pdfData = null;
    renderStatus = 'Preview outdated';
    if (!sameBook) { currentBookId = result.book.id; applyBookState(result); }
  }

  // ---- remembered workspace (workspace.json in the app config folder; never touches a manuscript) ---------------------
  let workspace = $state.raw<WorkspaceState>(sanitizeWorkspace(null));
  let currentBookId = '';
  let docStates = $state<Record<string, ViewState>>({});
  let previewPos = $state<{doc:number;line:number}|null>(null);
  let restoring = false;
  let stateTimer: number | undefined;
  function pathOf(index:number) { return index === -1 ? 'book.css' : book.sections[index]?.path ?? ''; }
  function indexOfPath(path:string) { return path === 'book.css' ? -1 : book.sections.findIndex(s => s.path === path); }
  function collectWorkspaceState(): WorkspaceState | null {
    if (!root) return null; // the bundled sample is not a publication
    for (const [i, ed] of Object.entries(editors)) if (ed && book.sections[Number(i)]) docStates[pathOf(Number(i))] = ed.getViewState();
    if (cssEditor) docStates['book.css'] = cssEditor.getViewState();
    const width = (sel: string) => { const w = document.querySelector<HTMLElement>(sel)?.offsetWidth; return w && w > 0 ? w : null; };
    const state: BookState = {
      doc: pathOf(tab === 'CSS' ? -1 : selected), openTabs: openTabs.map(pathOf).filter(Boolean), docs: { ...docStates },
      preview: previewPos, zoom: zoomMode, sidebar, previewOpen: preview, previewMode,
      libraryWidth: sidebar ? width('.workspace > .library') : null, previewWidth: preview ? width('.workspace > .preview') : null,
    };
    workspace = { ...workspace, lastBook: root, artwork: artPrefs, books: { ...workspace.books, [book.id]: state } };
    return workspace;
  }
  function flushWorkspaceState() {
    clearTimeout(stateTimer);
    const state = restoring ? null : collectWorkspaceState();
    if (state) void invoke('save_workspace_state', { state }).catch(() => {});
  }
  function scheduleWorkspaceSave() { if (restoring || !root) return; clearTimeout(stateTimer); stateTimer = window.setTimeout(flushWorkspaceState, 800); }
  function applyBookState(result: Loaded) {
    const paths = result.book.sections.map(s => s.path);
    const saved = sanitizeBookState(workspace.books[result.book.id], paths);
    if (!saved) return;
    restoring = true;
    docStates = { ...saved.docs };
    const active = indexOfPath(saved.doc);
    const tabs = saved.openTabs.map(indexOfPath).filter((i, k, all) => (i >= 0 || i === -1) && all.indexOf(i) === k);
    openTabs = tabs.length ? tabs : [Math.max(0, active)];
    if (active === -1) { tab = 'CSS'; if (!openTabs.includes(-1)) openTabs = [...openTabs, -1]; } else { selected = active; tab = 'Markdown'; if (!openTabs.includes(active)) openTabs = [...openTabs, active]; }
    zoomMode = saved.zoom; sidebar = saved.sidebar; preview = saved.previewOpen; previewMode = saved.previewMode;
    previewPos = saved.preview && saved.preview.doc < paths.length ? saved.preview : null;
    void tick().then(() => {
      const lib = document.querySelector<HTMLElement>('.workspace > .library'), pv = document.querySelector<HTMLElement>('.workspace > .preview');
      if (lib && saved.libraryWidth) lib.style.width = saved.libraryWidth + 'px';
      if (pv && saved.previewWidth) pv.style.width = saved.previewWidth + 'px';
      restoring = false;
    });
  }
  async function restoreLastBook() {
    try {
      workspace = sanitizeWorkspace(await invoke('load_workspace_state')); artPrefs = sanitizeArtworkPrefs(workspace.artwork);
      if (!workspace.lastBook || root) return;
      adopt(await invoke<Loaded>('reload_book', { root: workspace.lastBook }));
      say(`Reopened ${book.title}.`, 'info');
    } catch { /* the folder moved or was removed: stay on the dashboard */ }
  }


  // ---- publication layout (columns, chapter starts) is stored in book.json ----------------------------------------
  async function applyManifestPatch(patch: object, done: string) {
    if (!root) { // the bundled sample has no folder: keep the choice in memory only
      const p = patch as { layout?: Layout; sections?: { index: number; columns: 1|2|null; start: string|null }[] };
      if (p.layout) book = { ...book, layout: p.layout };
      if ((patch as {print?: unknown}).print !== undefined) book = { ...book, print: (patch as {print: unknown}).print };
      if ((patch as {stylesheet?: unknown}).stylesheet !== undefined) book = { ...book, stylesheet: (patch as {stylesheet: unknown}).stylesheet };
      for (const o of p.sections ?? []) book.sections[o.index] = { ...book.sections[o.index], columns: o.columns, start: (o.start === 'default' ? null : o.start) as 'page'|'continuous'|null };
      say(done + ' (sample only; it is not saved).', 'info'); return;
    }
    try {
      const result = await invoke<Loaded>('update_manifest', { root, expected: manifest, patch });
      book = result.book; manifest = result.manifest; say(done, 'ok');
    } catch (error) { say(`Could not save the setting: ${error}`, 'error'); }
  }
  function setLayout(change: Partial<Layout>) { return applyManifestPatch({ layout: { ...layout, ...change } }, 'Layout saved to book.json'); }
  function setSectionLayout(index: number, columns: 1|2|null, start: 'page'|'continuous'|'default') { return applyManifestPatch({ sections: [{ index, columns, start }] }, 'Document layout saved to book.json'); }


  // ---- settings and the reusable stylesheet library ---------------------------------------------------------------
  // A publication stores only the NAME of a library stylesheet (book.json "stylesheet": {"library":"rules.css"}); the file
  // is looked up in the folder chosen on each computer. If it is missing there, the built-in stylesheet is used and a
  // notice is shown; nothing is copied or overwritten. The publication's own book.css is always applied on top.
  let baseCss = $state(DEFAULT_STYLESHEET);
  let styleNote = $state('');
  let libraryStyles = $state<{name:string;bytes:number}[]>([]);
  let styleRefresh = $state(0);
  async function loadSettings() { try { appSettings = (await invoke<typeof appSettings|null>('get_settings')) ?? {}; } catch { /* sample mode */ } }
  async function refreshStyles() {
    const dir = appSettings.stylesheetDir;
    if (!dir) { libraryStyles = []; styleNote = ''; styleRefresh++; return; }
    try { libraryStyles = await invoke<{name:string;bytes:number}[]>('list_stylesheets', { dir }); } catch (error) { libraryStyles = []; say(`Stylesheet folder: ${error}`, 'warn'); }
    styleRefresh++;
  }
  function chosenLibraryStyle(): string | null { const c = book.stylesheet as {library?:string}|string|null|undefined; return c && typeof c === 'object' && typeof c.library === 'string' ? c.library : null; }
  let styleToken = 0;
  async function resolveBase() {
    const name = chosenLibraryStyle(), dir = appSettings.stylesheetDir, token = ++styleToken;
    if (!name) { baseCss = DEFAULT_STYLESHEET; styleNote = ''; return; }
    if (!dir) { baseCss = DEFAULT_STYLESHEET; styleNote = `This publication uses the stylesheet "${name}", but no stylesheet folder is set on this computer. The built-in stylesheet is used instead.`; return; }
    try { const css = await invoke<string>('read_stylesheet', { dir, name }); if (token === styleToken) { baseCss = css; styleNote = ''; } }
    catch (error) { if (token === styleToken) { baseCss = DEFAULT_STYLESHEET; styleNote = `The stylesheet "${name}" could not be used (${error}). The built-in stylesheet is used instead.`; } }
  }
  $effect(() => { void book.stylesheet; void appSettings.stylesheetDir; void styleRefresh; void resolveBase(); });
  async function chooseStyleFolder() {
    const dir = await invoke<string | null>('choose_folder', { title: 'Choose the folder that holds your reusable stylesheets' }).catch(() => null);
    if (!dir) return;
    try { appSettings = await invoke('save_app_settings', { patch: { stylesheetDir: dir } }); await refreshStyles(); say(`${libraryStyles.length} stylesheet${libraryStyles.length === 1 ? '' : 's'} found in ${dir}`, 'ok'); }
    catch (error) { say(String(error), 'error'); }
  }
  async function clearStyleFolder() { try { appSettings = await invoke('save_app_settings', { patch: { stylesheetDir: null } }); await refreshStyles(); say('Stylesheet folder cleared. Publications fall back to the built-in stylesheet.', 'info'); } catch (error) { say(String(error), 'error'); } }
  async function chooseStylesheet(value: string) { await applyManifestPatch({ stylesheet: value === '' ? 'default' : { library: value } }, 'Stylesheet choice saved to book.json'); }
  async function saveDefaultLayout(change: Partial<Layout>) {
    const next = { ...parseLayout(appSettings.defaultLayout), ...change };
    try { appSettings = await invoke('save_app_settings', { patch: { defaultLayout: next } }); say('Application default layout saved.', 'ok'); } catch (error) { say(String(error), 'error'); }
  }
  async function forgetWorkspace() {
    clearTimeout(stateTimer); workspace = sanitizeWorkspace(null); docStates = {}; previewPos = null;
    try { await invoke('save_workspace_state', { state: workspace }); say('Remembered workspace positions cleared. Manuscripts were not touched.', 'ok'); } catch (error) { say(String(error), 'error'); }
  }

  // ---- saving -------------------------------------------------------------------------------------------------
  type Outcome = {ok:true;name:string;path:string} | {ok:false;name:string;error:string};
  async function saveDoc(index:number): Promise<Outcome> {
    const isCss = index === -1, path = docPath(index), name = docName(index);
    const text = isCss ? stylesheet : drafts[index];
    const content = toDiskText(text, isCss ? eolCss : eols[index]);
    try {
      const result = await invoke<SaveResult>('save_source', { root, path, expected: isCss ? diskCss : disk[index], content });
      if (isCss) { diskCss = content; originalCss = text; } else { disk[index] = content; originals[index] = text; }
      conflicts = conflicts.filter(p => p !== path);
      return { ok: true, name, path: result.path };
    } catch (error) {
      const text = String(error);
      if (text.includes('changed on disk') && !conflicts.includes(path)) conflicts = [...conflicts, path];
      return { ok: false, name, error: text };
    }
  }
  async function saveCurrent(): Promise<boolean> {
    if (!root) { say('This is the bundled sample, which cannot be saved. Create or open a book first.', 'warn'); return false; }
    if (saving) return false;
    const index = tab === 'CSS' ? -1 : selected;
    if (!documentDirty(index)) { say(`${docName(index)} has no unsaved changes.`); return true; }
    saving = true;
    try {
      const outcome = await saveDoc(index);
      if (outcome.ok) say(`Saved ${outcome.path}`, 'ok'); else say(`Could not save ${outcome.name}: ${outcome.error}`, 'error');
      return outcome.ok;
    } finally { saving = false; }
  }
  async function saveAll(): Promise<boolean> {
    if (!root) { say('This is the bundled sample, which cannot be saved. Create or open a book first.', 'warn'); return false; }
    if (saving) return false;
    const targets = [...dirtyDocs];
    if (!targets.length) { say('No unsaved changes.'); return true; }
    saving = true;
    try {
      const saved: string[] = [], failed: string[] = [];
      for (const index of targets) {
        const outcome = await saveDoc(index);
        if (outcome.ok) saved.push(outcome.path); else failed.push(`${outcome.name}: ${outcome.error}`);
      }
      if (failed.length) say(`${failed.length} not saved. ${failed.join(' | ')}${saved.length ? ` Saved: ${saved.join(', ')}` : ''}`, 'error');
      else say(saved.length === 1 ? `Saved ${saved[0]}` : `Saved ${saved.length} files: ${saved.join(', ')}`, 'ok');
      return failed.length === 0;
    } finally { saving = false; }
  }
  function onKey(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (view === 'workspace') void (event.shiftKey ? saveAll() : saveCurrent());
    }
  }
  $effect(() => { void invoke('set_unsaved', { unsaved: dirty && !!root }).catch(() => {}); });

  // ---- external changes ---------------------------------------------------------------------------------------
  async function reloadDocument(index:number, quiet=false) {
    const path = docPath(index);
    try {
      const raw = await invoke<string>('reload_source', { root, path });
      const text = toEditorText(raw);
      if (index === -1) { diskCss = raw; originalCss = text; stylesheet = text; eolCss = detectEol(raw); }
      else { disk[index] = raw; originals[index] = text; drafts[index] = text; eols[index] = detectEol(raw); }
      conflicts = conflicts.filter(p => p !== path);
      say(quiet ? `${docName(index)} changed outside Imprint and was reloaded.` : `${docName(index)} reloaded from disk.`, quiet ? 'warn' : 'ok');
    } catch (error) { say(`Could not reload ${docName(index)}: ${error}`, 'error'); }
  }
  async function reloadBook() {
    if (!root || busy) return;
    if (dirty && !confirm('Reload the book from disk and discard unsaved changes?')) return;
    try { adopt(await invoke<Loaded>('reload_book', { root })); say('Book reloaded from disk.', 'ok'); }
    catch (error) { say(String(error), 'error'); }
  }
  async function checkExternal() {
    if (!root || saving || busy) return;
    const known = [{ path: 'book.json', expected: manifest }, ...book.sections.map((s, i) => ({ path: s.path, expected: disk[i] })), { path: book.css, expected: diskCss }];
    let changed: string[];
    try { changed = (await invoke<string[]>('external_changes', { root, known })) ?? []; } catch { return; }
    for (const path of changed) {
      if (path === 'book.json') { manifestChanged = true; continue; }
      const index = path === book.css ? -1 : book.sections.findIndex(s => s.path === path);
      if (index === -1 && path !== book.css) continue;
      if (!documentDirty(index)) await reloadDocument(index, true);
      else if (!conflicts.includes(path)) conflicts = [...conflicts, path];
    }
  }
  const conflictIndex = (path:string) => path === book.css ? -1 : book.sections.findIndex(s => s.path === path);

  // ---- books and library --------------------------------------------------------------------------------------
  async function createCollection() {
    if (busy || (dirty && !confirm('Discard unsaved changes?'))) return;
    const r = await viaDialog('Waiting for the folder dialog…', () => invoke<{library:Library;created:string[];errors:string[]} | null>('create_collection',{author:newAuthor,pageSize}));
    const result = r?.value; if (!result) return;
    library = result.library;
    say(result.created.length + ' of 12 publications created. ' + result.errors.join('; '), result.errors.length ? 'warn' : 'ok');
    if (!result.errors.length) { creating = false; collectionMode = false; }
  }
  async function createBook() {
    if (busy || !newTitle.trim() || (dirty && !confirm('Discard unsaved changes?'))) return;
    const r = await viaDialog('Waiting for the folder dialog…', () => invoke<Loaded | null>('create_book', {title:newTitle, author:newAuthor, template:newTemplate, pageSize}));
    const result = r?.value; if (!result) return;
    adopt(result); creating = false; newTitle = ''; newAuthor = ''; say(`Book created in ${result.root}`, 'ok');
  }
  async function loadRemembered() {
    try { const result = await invoke<Library|null>('load_library'); libraryNote = ''; if (result) library = result; }
    catch (error) { libraryNote = String(error); }
  }
  function openLibrary() { view = 'library'; void loadRemembered(); }
  // A native file dialog can open behind the window; the buttons stay locked only while it is awaited, and "Stop waiting" always frees them.
  let dialogWait = $state(''), dialogToken = 0;
  async function viaDialog<T>(what: string, run: () => Promise<T>): Promise<{ value: T } | null> {
    const token = ++dialogToken; busy = true; dialogWait = what;
    try { const value = await run(); return token === dialogToken ? { value } : null; }
    catch (error) { if (token === dialogToken) say(String(error), 'error'); return null; }
    finally { if (token === dialogToken) { busy = false; dialogWait = ''; } }
  }
  function stopWaiting() { dialogToken++; busy = false; dialogWait = ''; say('Stopped waiting for the dialog. If it is still open, it may be behind this window; close it.', 'warn'); }
  let scanInfo = $state(''), scanning = $state(false);
  const clock = () => new Date().toLocaleTimeString();
  function describeLibrary(l: Library, before?: Library | null) {
    const was = new Set((before?.books ?? []).map(b => b.root)), now = new Set(l.books.map(b => b.root));
    const added = l.books.filter(b => !was.has(b.root)).length, removed = before ? [...was].filter(r => !now.has(r)).length : 0;
    return `Scanned ${l.root} at ${clock()}: ${l.books.length} book${l.books.length === 1 ? '' : 's'} (${l.foldersScanned} folders checked)` + (before ? `; ${added} new, ${removed} no longer there` : '') + `; ${l.candidates.length} folder${l.candidates.length === 1 ? '' : 's'} with Markdown not imported yet.`;
  }
  async function changeLibraryLocation() {
    if (busy) return;
    const r = await viaDialog('Waiting for the folder dialog…', () => invoke<Library|null>('choose_library_location'));
    if (r?.value) { library = r.value; libraryNote = ''; scanInfo = describeLibrary(r.value); say(scanInfo, 'ok'); }
  }
  async function refreshLibrary() {
    if (busy) return;
    if (!library) { await loadRemembered(); return; }
    busy = true; scanning = true; scanInfo = `Scanning ${library.root}…`;
    try {
      const [fresh] = await Promise.all([invoke<Library>('refresh_library',{root:library.root}), new Promise(r => setTimeout(r, 350))]);
      scanInfo = describeLibrary(fresh, library); library = fresh; libraryNote = ''; say(scanInfo, 'ok');
    } catch (error) { libraryNote = `The library could not be scanned: ${error}`; scanInfo = ''; } finally { busy = false; scanning = false; }
  }
  // ---- import an existing Markdown manuscript (files are never changed; Imprint adds only book.json and .imprint/book.css) ----
  type Pick = { path: string; on: boolean; title: string };
  let imp = $state<{ report: ScanReport; picks: Pick[]; title: string; author: string; only: string; working: boolean; note: string } | null>(null);
  const parentDir = (p: string) => p.replace(/[\\/][^\\/]*$/, '');
  async function startImport(path: string, only = '') {
    if (busy || (dirty && !confirm('Discard unsaved changes?'))) return;
    busy = true; say(`Scanning ${path}…`, 'info');
    try {
      const report = await invoke<ScanReport>('scan_manuscripts', { path });
      if (report.native) { adopt(await invoke<Loaded>('open_book_at', { root: report.root })); say('This folder is already an Imprint book; it was opened as it is.', 'ok'); return; }
      const picks = report.files.map(f => ({ path: f.path, title: f.title, on: only ? f.path === only : f.overlaps.length === 0 }));
      imp = { report, picks, title: report.suggestedTitle, author: '', only, working: false, note: '' };
      say(`${report.files.length} Markdown file${report.files.length === 1 ? '' : 's'} and ${report.imageFiles.length} picture${report.imageFiles.length === 1 ? '' : 's'} found. Nothing has been changed.`, 'ok');
    } catch (error) { say(`The folder could not be scanned: ${error}`, 'error'); } finally { busy = false; }
  }
  async function importFolder() { if (busy) return; const r = await viaDialog('Waiting for the folder dialog…', () => invoke<string|null>('choose_manuscript_folder')); if (r?.value) await startImport(r.value); }
  async function importFile() { if (busy) return; const r = await viaDialog('Waiting for the file dialog…', () => invoke<string|null>('choose_markdown_file')); if (r?.value) { const dir = parentDir(r.value), name = r.value.slice(dir.length + 1); await startImport(dir, name); } }
  function movePick(i: number, d: number) { if (!imp) return; const j = i + d; if (j < 0 || j >= imp.picks.length) return; const a = imp.picks; [a[i], a[j]] = [a[j], a[i]]; }
  const impFile = (path: string) => imp?.report.files.find(f => f.path === path);
  const impIssues = $derived.by(() => {
    if (!imp) return { missing: [] as string[], outside: [] as string[], remote: 0, consolidated: [] as string[] };
    const on = imp.picks.filter(p => p.on), missing: string[] = [], outside: string[] = []; let remote = 0;
    for (const p of on) for (const im of impFile(p.path)?.images ?? []) { if (im.status === 'missing') missing.push(`${p.path}: ${im.src}`); else if (im.status === 'outside') outside.push(`${p.path}: ${im.src}`); else if (im.status === 'remote') remote++; }
    return { missing, outside, remote, consolidated: on.filter(p => (impFile(p.path)?.overlaps.length ?? 0) > 0).map(p => p.path) };
  });
  async function confirmImport() {
    if (!imp || imp.working) return;
    const picks = imp.picks.filter(p => p.on).map(p => ({ path: p.path, title: p.title.trim() || null }));
    if (!picks.length) { imp.note = 'Select at least one Markdown file.'; return; }
    imp.working = true; imp.note = '';
    try { const loaded = await invoke<Loaded>('import_manuscript', { root: imp.report.root, picks, title: imp.title.trim() || imp.report.suggestedTitle, author: imp.author }); const n = picks.length; imp = null; adopt(loaded); say(`Imported ${n} Markdown file${n === 1 ? '' : 's'} from ${loaded.root}. Your files were not changed; Imprint added book.json and .imprint/book.css.`, 'ok'); }
    catch (error) { if (imp) { imp.working = false; imp.note = String(error); } }
  }
  async function switchBook(bookRoot:string) {
    if (!library || !bookRoot || busy || bookRoot===root) { if(bookRoot===root) view='workspace'; return; }
    if (dirty && !confirm('Discard unsaved changes and switch books?')) return;
    busy = true; say('');
    try { adopt(await invoke<Loaded>('open_library_book',{root:library.root,bookRoot})); }
    catch (error) { say(String(error), 'error'); } finally { busy = false; }
  }
  async function openBook() {
    if (busy || (dirty && !confirm('Discard unsaved changes and open another book?'))) return;
    const r = await viaDialog('Waiting for the folder dialog…', () => invoke<Loaded | null>('open_book'));
    if (r?.value) adopt(r.value);
  }

  // ---- chapters and sections ----------------------------------------------------------------------------------
  async function manage(action: string, index: number, extra: {to?:number;title?:string;kind?:string;renameFile?:boolean} = {}) {
    if (!root || busy || saving) return;
    if (action === 'remove' && !confirm(`Remove "${docName(index)}" from the publication? The source file is kept on disk.`)) return;
    if (dirty) {
      say('Saving your changes before changing the structure…');
      if (!(await saveAll())) { say('Structure not changed: some documents could not be saved (see the message above, or reload the conflicting file).', 'error'); return; }
    }
    const keepPath = tab === 'Markdown' ? (action === 'rename' && index === selected ? undefined : book.sections[selected]?.path) : undefined;
    busy = true;
    try {
      let result: Loaded, note = '', renamedPath = '';
      if (action === 'rename' && extra.renameFile) {
        const r = await invoke<{loaded:Loaded;new_path:string;warnings:string[]}>('rename_section', { root, expected: manifest, index, title: extra.title ?? '' });
        result = r.loaded; renamedPath = r.new_path; note = r.warnings.join(' ');
      } else result = await invoke<Loaded>('manage_section', { root, expected: manifest, action, index, title: extra.title ?? '', kind: extra.kind ?? 'chapter', to: extra.to ?? null });
      if (renamedPath && book.sections[index]) docStates = Object.fromEntries(Object.entries(docStates).map(([k, v]) => [k === book.sections[index].path ? renamedPath : k, v]));
      adopt(result);
      let next = keepPath ? result.book.sections.findIndex(s => s.path === keepPath) : -1;
      if (action === 'add') next = result.book.sections.length - 1;
      if (renamedPath || (action === 'rename' && index === selected)) next = index;
      if (next < 0) next = Math.max(0, Math.min(result.book.sections.length - 1, index));
      selectDocument(next);
      say((action === 'remove' ? 'Removed from the publication. The source file is still on disk.' : renamedPath ? `Renamed. The file is now ${renamedPath}.` : 'Publication structure updated and saved in book.json.') + (note ? ' ' + note : ''), 'ok');
    } catch (error) { say(String(error), 'error'); } finally { busy = false; }
  }
  function openDialog(mode:'chapter'|'section'|'rename', index=selected) {
    if (!root) { say('Create or open a book to manage chapters. The bundled sample is read-only.', 'warn'); return; }
    dialog = { mode, title: mode === 'rename' ? docName(index) : '', kind: mode === 'chapter' ? 'chapter' : 'front-matter', index, renameFile: true };
  }
  async function submitDialog() {
    if (!dialog || !dialog.title.trim()) return;
    const d = dialog; dialog = null;
    if (d.mode === 'rename') await manage('rename', d.index, { title: d.title, renameFile: d.renameFile });
    else await manage('add', 0, { title: d.title, kind: d.kind });
  }
  function onDragStart(event: DragEvent, i: number) { dragFrom = i; event.dataTransfer?.setData('text/plain', String(i)); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'; }
  function onDragOver(event: DragEvent, i: number) { if (dragFrom === null) return; event.preventDefault(); dragOver = i; }
  async function onDrop(event: DragEvent, i: number) {
    event.preventDefault();
    const from = dragFrom; dragFrom = null; dragOver = null;
    if (from === null || from === i) return;
    await manage('move', from, { to: i });
  }
  async function validateBook() {
    if (!root || busy) return;
    busy = true;
    try { say(await invoke<string>('validate_book',{root}), 'info'); }
    catch (error) { say(String(error), 'error'); } finally { busy = false; }
  }

  // ---- live page preview (derived from the Markdown drafts; never edited directly) ------------------------------
  let previewMode = $state<'pages'|'pdf'>('pages');
  let previewHost = $state<HTMLDivElement>();
  let scheduler: PreviewScheduler | undefined;
  let zoomMode = $state<'width'|'page'|number>('width');
  let renderStatus = $state<PreviewStatus>('Initializing');
  let pageInfo = $state('');
  let pageError = $state('');
  let imageUrls = $state<Record<string,string>>({});
  let artLoaded = $state(false), artItems = $state<ArtItem[]>([]), sharedItems = $state<ArtItem[]>([]), artNote = $state(''), artPrefs = $state<ArtworkPrefs>({ ...DEFAULT_ARTWORK_PREFS });
  let editors = $state<Record<number, SourceEditor | undefined>>({});
  let cssEditor = $state<SourceEditor | undefined>();
  const loadingImages = new Set<string>();
  const rootRelative = (p:string) => p.replace(/^(\.\.?\/)+/, '');
  // Every picture file in the publication folder (any folder name). Documents refer to pictures relative to themselves, so each is normalised in memory (the Markdown on disk is untouched).
  let imageIndex = $state<Set<string>>(new Set());
  const docText = (i: number) => normalizeDoc(drafts[i] ?? '', book.sections[i]?.path ?? '', imageIndex);
  const isBookPicture = (p: string) => /^artwork\//.test(p) || imageIndex.has(decodePath(p));
  const refsOf = (i: number) => artworkRefs(docText(i), isBookPicture);
  // Sample artwork for the bundled sample workspace (no book folder): lets the Artwork Library and the picture tools be tried and tested.
  const svgArt = (a:string,b:string,label:string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="400" fill="url(#g)"/><circle cx="300" cy="200" r="90" fill="none" stroke="#fff" stroke-width="10"/><path d="M0 400L220 250L360 340L600 160V400Z" fill="#fff" fill-opacity=".25"/><title>${label}</title></svg>`;
  const SAMPLE_ART: Record<string,string> = { 'artwork/sample-banner.svg': svgArt('#3d5f80','#a9c1d9','Sample banner'), 'artwork/sample-badge.svg': svgArt('#7a5c1e','#e0c98a','Sample badge') };
  const sampleUrls: Record<string,string> = {}; // plain cache: filling it during rendering is allowed
  function resolveImage(path:string) {
    const key = decodePath(rootRelative(path));
    if (imageUrls[key]) return imageUrls[key];
    if (!root && SAMPLE_ART[key]) return (sampleUrls[key] ??= URL.createObjectURL(new Blob([SAMPLE_ART[key]], { type: 'image/svg+xml' })));
    if (root && !loadingImages.has(key) && (key.startsWith('artwork/') || imageIndex.has(key))) {
      loadingImages.add(key);
      invoke<number[]>('read_image', { root, path: key }).then(bytes => {
        const ext = key.split('.').at(-1)!.toLowerCase();
        const type = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        imageUrls[key] = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
      }).catch(() => { loadingImages.delete(key); });
    }
    return imageUrls[key] ?? '';
  }
  type Info = { path: string; size: number; modified: number };
  const toItem = (i: Info, scope: 'book'|'shared', cats: Record<string,string>): ArtItem => ({ path: i.path, name: i.path.split('/').at(-1) ?? i.path, size: i.size, modified: i.modified, category: cats[i.path] ?? '', scope });
  async function loadArtwork() {
    if (!root) { imageIndex = new Set(); artItems = Object.entries(SAMPLE_ART).map(([path, svg]) => toItem({ path, size: svg.length, modified: 0 }, 'book', {})); sharedItems = []; return; }
    try { imageIndex = new Set(await invoke<string[]>('list_images', { root })); } catch { imageIndex = new Set(); }
    try {
      const [list, cats] = await Promise.all([invoke<Info[]>('artwork_list', { root }), invoke<Record<string,string>>('artwork_meta_read', { root }).catch(() => ({}))]);
      artItems = list.map(i => toItem(i, 'book', cats)); artNote = ''; artLoaded = true;
    } catch (error) { artItems = []; artNote = `The publication's artwork folder could not be read: ${error}`; }
    if (appSettings.sharedArtworkDir) {
      try {
        const [list, cats] = await Promise.all([invoke<Info[]>('shared_artwork_list'), invoke<Record<string,string>>('artwork_meta_read', { root: null }).catch(() => ({}))]);
        sharedItems = list.map(i => toItem(i, 'shared', cats));
      } catch (error) { sharedItems = []; artNote = String(error); }
    } else sharedItems = [];
  }
  // Usage of each publication picture: how many placements, in which documents (scanned from the Markdown, which is authoritative).
  const artUsage = $derived.by(() => {
    const out: Record<string, Usage> = {};
    book.sections.forEach((s, i) => {
      for (const m of docText(i).matchAll(IMAGE_RE)) { const u = out[m[2]] ?? (out[m[2]] = { count: 0, docs: [] }); u.count++; const name = s.title || s.path.split('/').at(-1) || s.path; if (!u.docs.includes(name)) u.docs.push(name); }
    });
    return out;
  });
  const artMissing = $derived(root ? Object.keys(artUsage).filter(p => isLocalRef(p) && !(/^artwork\//.test(p) ? artItems.some(i => i.path === p) : imageIndex.has(decodePath(p))) && (artLoaded || p.startsWith('artwork/'))) : []);
  const sharedUrls: Record<string,string> = {}; let sharedTick = $state(0); // plain cache + a counter so thumbnails appear when loaded
  function artThumb(i: ArtItem): string {
    if (i.scope === 'book') return resolveImage(i.path);
    void sharedTick;
    if (sharedUrls[i.path] === undefined) { sharedUrls[i.path] = ''; invoke<number[]>('shared_artwork_read', { path: i.path }).then(b => { const ext = i.path.split('.').at(-1)!.toLowerCase(); sharedUrls[i.path] = URL.createObjectURL(new Blob([new Uint8Array(b)], { type: ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}` })); sharedTick++; }).catch(() => {}); }
    return sharedUrls[i.path] ?? '';
  }
  function setArtPrefs(p: Partial<ArtworkPrefs>) { artPrefs = { ...artPrefs, ...p }; scheduleWorkspaceSave(); }
  async function artImport(files: File[]) {
    if (artPrefs.scope === 'shared') {
      let n = 0, dup = 0;
      for (const f of files) { try { const r = await invoke<{path:string;duplicate:boolean}>('shared_artwork_import', { name: f.name, bytes: Array.from(new Uint8Array(await f.arrayBuffer())) }); r.duplicate ? dup++ : n++; } catch (error) { say(String(error), 'error'); } }
      await loadArtwork(); artNote = `Imported ${n} file${n === 1 ? '' : 's'} into the shared library${dup ? `; ${dup} already there` : ''}.`; return;
    }
    if (!root) { artNote = 'Open or create a book to import artwork into its artwork/ folder. The sample workspace has two built-in sample pictures.'; return; }
    const before = artItems.length; await importImages(files); await loadArtwork();
    artNote = `${artItems.length - before} new file${artItems.length - before === 1 ? '' : 's'} added to artwork/${files.length - (artItems.length - before) > 0 ? `; ${files.length - (artItems.length - before)} identical to a file already there, so the existing one is used` : ''}.`;
  }
  async function setCategory(i: ArtItem, c: string) {
    const list = i.scope === 'shared' ? sharedItems : artItems; const cats: Record<string,string> = {};
    for (const x of list) { const v = x.path === i.path ? c.trim() : x.category; if (v) cats[x.path] = v; }
    try { await invoke('artwork_meta_write', { root: i.scope === 'book' ? root : null, categories: cats }); await loadArtwork(); } catch (error) { say(String(error), 'error'); }
  }
  // Deleting and replacing are explicit and always say what they affect. Deleting moves the file to .imprint-trash/ (never purged).
  let artConfirm = $state<null|{title:string;lines:string[];confirm:string;run:()=>Promise<void>|void}>(null);
  function askDelete(i: ArtItem) {
    const u = i.scope === 'book' ? artUsage[i.path] : undefined;
    const lines = [u?.count ? `This picture is placed ${u.count} time${u.count === 1 ? '' : 's'} in: ${u.docs.join(', ')}. Those places will show a "missing artwork" notice until you replace or remove the placements.` : 'It is not used in any document.', i.scope === 'shared' ? 'Publications that already copied it keep their own copy.' : 'The file is moved to the .imprint-trash folder inside the publication, so it can be restored by moving it back.'];
    artConfirm = { title: `Delete ${i.name}?`, lines, confirm: u?.count ? 'Delete anyway' : 'Delete', run: async () => {
      try { await invoke(i.scope === 'book' ? 'artwork_trash' : 'shared_artwork_trash', i.scope === 'book' ? { root, path: i.path } : { path: i.path }); await loadArtwork(); say(`${i.name} moved to the trash folder.`, 'ok'); } catch (error) { say(String(error), 'error'); } } };
  }
  let replaceFrom = $state<ArtItem | null>(null);
  function applyReplace(from: ArtItem, to: ArtItem) {
    const u = artUsage[from.path]; const docs = book.sections.map((_, i) => i).filter(i => (drafts[i] ?? '').includes(`](${from.path})`));
    artConfirm = { title: `Use ${to.name} instead of ${from.name}?`, lines: [u?.count ? `${u.count} placement${u.count === 1 ? ' is' : 's are'} in: ${u.docs.join(', ')}. Their size and formatting are kept.` : 'No document uses it yet, so nothing changes.', `${from.name} itself is not deleted.`], confirm: 'Replace usages', run: () => {
      for (const i of docs) { const next = drafts[i].split(`](${from.path})`).join(`](${to.path})`); const ed = editors[i]; if (ed) ed.applyText(next); else drafts[i] = next; }
      say(`${docs.length} document${docs.length === 1 ? '' : 's'} now use ${to.name}.`, 'ok'); } };
  }
  async function pickFor(item: ArtItem) { // item may be shared: copy it into the publication first
    if (item.scope === 'shared') {
      try { const r = await invoke<{path:string;duplicate:boolean}>('shared_artwork_use', { root, path: item.path }); await loadArtwork(); return artItems.find(x => x.path === r.path) ?? toItem({ path: r.path, size: item.size, modified: item.modified }, 'book', {}); }
      catch (error) { say(String(error), 'error'); return null; }
    }
    return item;
  }
  async function chooseSharedFolder() {
    const dir = await invoke<string | null>('choose_folder', { title: 'Choose the shared Artwork Library folder' }).catch(() => null); if (!dir) return;
    try { appSettings = await invoke('save_app_settings', { patch: { sharedArtworkDir: dir } }); await loadArtwork(); say(`Shared Artwork Library: ${dir}`, 'ok'); } catch (error) { say(String(error), 'error'); }
  }
  async function clearSharedFolder() { try { appSettings = await invoke('save_app_settings', { patch: { sharedArtworkDir: null } }); setArtPrefs({ scope: 'book' }); await loadArtwork(); say('Shared Artwork Library cleared. Publications keep their own artwork.', 'ok'); } catch (error) { say(String(error), 'error'); } }
  $effect(() => { void root; imageUrls = {}; loadingImages.clear(); void loadArtwork(); });
  function previewCss(bleed = 0) { return buildPreviewCss(layout, sectionLayouts, stylesheet, baseCss + '\n', bleed && printGeom ? { ...printGeom, bleed } : printGeom); }
  function sectionHtml(i: number) { return `<section data-doc="${i}" class="${sectionClass(layout, sectionLayouts[i])}">${renderDocument(docText(i), resolveImage)}</section>`; }
  function bookBody() { return book.sections.map((_, i) => sectionHtml(i)).join('\n'); }
  // ---- chapter-scoped working preview -------------------------------------------------------------------------
  // A document that starts on a new page begins a "unit"; units paginate independently, so one unit can be laid out alone and
  // the page numbers of the others are added up. Page counts are cached per unit (key = stylesheet + geometry + the unit's text),
  // so an edit invalidates only its own unit and later units are renumbered by arithmetic. Anything else (stylesheet,
  // page size, margins, column settings) changes the key of every unit. `@page :first/:blank/:nth()` rules depend on the position
  // in the book, so a stylesheet that uses them is always rendered as a whole book. Mirrored `:left`/`:right` margins are supported: a chapter that
  // starts on an even page is laid out with the two rules swapped, and page counts are cached per start-page parity.
  const CHAPTER_AUTO_CHARS = 150_000;
  let scopeMode = $state<'auto' | 'book' | 'chapter'>('auto');
  const unitPages = new Map<string, number>();
  let unitTick = $state(0), bookNote = $state(''), scopeNote = $state(''), scopeWhy = $state('');
  let measureTimer: number | undefined;
  function unitKeyOf(u: number[], css: string) { return cacheKey(css + '\u0001' + u.map(i => sectionClass(layout, sectionLayouts[i]) + '\u0002' + (drafts[i] ?? '')).join('\u0000')); }
  function scopePlan() {
    const units = chapterUnits(layout, sectionLayouts), css = previewCss(), blocker = scopeBlocker(css);
    let chars = 0; for (const d of drafts) chars += d?.length ?? 0;
    const wants = scopeMode === 'chapter' || (scopeMode === 'auto' && chars > CHAPTER_AUTO_CHARS);
    const on = wants && !blocker && units.length > 1;
    return { units, css, blocker, wants, on, active: on ? Math.max(0, units.findIndex(u => u.includes(selected))) : -1 };
  }
  // A unit is cached per start-page parity, because mirrored (:left/:right) page rules make odd and even start pages paginate differently.
  const parityKey = (base: string, start: number) => `${base}|${start % 2}`;
  function startPageOf(units: number[][], css: string, active: number) {
    void unitTick; let start = 1, exact = true;
    for (let k = 0; k < active; k++) {
      const base = unitKeyOf(units[k], css), n = unitPages.get(parityKey(base, start));
      if (n === undefined) { exact = false; start += unitPages.get(parityKey(base, start + 1)) ?? 0; } else start += n;
    }
    return { start, exact };
  }
  $effect(() => {
    const host = previewHost;
    if (!host || view !== 'workspace' || !preview || previewMode !== 'pages') return;
    const instance = new PreviewScheduler(host, i => { pageError = i.error ?? ''; if (!i.error) { pageInfo = `${i.pages} page${i.pages === 1 ? '' : 's'} · rendered in ${i.renderMs} ms`; recordScope(i.pages); } }, onPageClick, onPageAction, 350, '/preview-frame.html', status => { renderStatus = status; });
    instance.initialAnchor = untrack(() => previewPos ? { doc: previewPos.doc, line: previewPos.line } : null); instance.onScroll = (p) => { if (p) previewPos = p; };
    scheduler = instance;
    pageInfo = 'Rendering…'; pageError = '';
    return () => { instance.destroy(); if (scheduler === instance) { scheduler = undefined; renderStatus = 'Preview outdated'; } };
  });
  $effect(() => {
    if (!previewHost || view !== 'workspace' || !preview || previewMode !== 'pages') return;
    void imageUrls; void session;
    const plan = scopePlan();
    if (!plan.on) { pendingUnit = null; scopeNote = ''; scopeWhy = plan.wants ? (plan.blocker ? ` · whole book: ${plan.blocker}, so pages cannot be laid out one chapter at a time` : ' · whole book: only one chapter') : ''; scheduler?.request(bookBody(), plan.css); return; }
    scopeWhy = '';
    const unit = plan.units[plan.active], { start, exact } = startPageOf(plan.units, plan.css, plan.active);
    pendingUnit = { key: parityKey(unitKeyOf(unit, plan.css), start), start, exact, count: plan.units.length, active: plan.active };
    const reset = start > 1 ? `\nsection[data-doc="${unit[0]}"]{counter-reset:page ${start}}` : '';
    scheduler?.request(unit.map(sectionHtml).join('\n'), (start % 2 === 0 ? swapSides(plan.css) : plan.css) + reset);
  });
  let pendingUnit: { key: string; start: number; exact: boolean; count: number; active: number } | null = null;
  function recordScope(pages: number) {
    const u = pendingUnit; if (!u) { scopeNote = ''; return; }
    if (u.exact) unitPages.set(u.key, pages);
    scopeNote = ` · chapter ${u.active + 1} of ${u.count}, pages ${u.start}–${u.start + pages - 1}${u.exact ? '' : ' (numbers provisional until the book is measured)'}`;
  }
  // Book pass: counts the pages of every unit that has no cached count, in a hidden frame, after edits settle.
  $effect(() => {
    if (!previewHost || view !== 'workspace' || !preview || previewMode !== 'pages' || !scheduler) return;
    const plan = scopePlan(); void drafts;
    clearTimeout(measureTimer);
    if (!plan.on) { bookNote = ''; return; }
    const sched = scheduler;
    measureTimer = window.setTimeout(async () => {
      const bases = plan.units.map(u => unitKeyOf(u, plan.css));
      const chain = () => { let start = 1, exact = true; for (const b of bases) { const n = unitPages.get(parityKey(b, start)); if (n === undefined) { exact = false; break; } start += n; } return { total: start - 1, exact }; };
      if (chain().exact) { bookNote = `Book: ${chain().total} pages, every chapter measured`; unitTick++; return; }
      const missing = bases.filter((_, i) => i >= 0).length; let done = 0; bookNote = `Book: measuring chapters…`;
      const known: Record<string, number> = Object.fromEntries(unitPages);
      const ok = await sched.measure(plan.units.map((u, i) => ({ key: bases[i], body: u.map(sectionHtml).join('\n') })), plan.css, known, (key, pages) => { unitPages.set(key, pages); bookNote = `Book: measured ${++done} of ${missing} chapters…`; });
      if (!ok) { bookNote = 'Book measurement did not finish (outdated)'; return; }
      for (const k of [...unitPages.keys()]) if (!bases.includes(k.split('|')[0])) unitPages.delete(k);
      const c = chain(); bookNote = c.exact ? `Book: ${c.total} pages, every chapter measured` : 'Book measurement incomplete (outdated)'; unitTick++;
    }, todoDelay);
  });
  const todoDelay = 1500;
  $effect(() => {
    if (!previewHost || view !== 'workspace' || !preview || previewMode !== 'pages') return;
    scheduler?.setZoom(zoomMode);
  });
  /** Manual refresh: shows the pages tab and renders now (no debounce), whatever the stylesheet holds. */
  function refreshPreview() {
    if (!preview) preview = true;
    previewMode = 'pages';
    pageInfo = 'Rendering…';
    void tick().then(() => scheduler?.request(bookBody(), previewCss(), 0));
  }
  $effect(() => { void [selected, tab, openTabs.length, zoomMode, sidebar, preview, previewMode, previewPos, root]; scheduleWorkspaceSave(); });
  let imageSel = $state<null|{doc:number;line:number;index:number;path:string;attrs:ImageAttrs}>(null);
  function imageLocation(sel:{doc:number;line:number;index:number}) {
    const ed = editors[sel.doc]; if (!ed) return null;
    const lines: string[] = []; for (let n = 1; ; n++) { const t = ed.lineText(n); if (t === null) break; lines.push(t); }
    const hit = locateImage(lines, sel.line - 1, sel.index); return hit ? { ed, text: lines[hit.line], line: hit.line + 1, nth: hit.nth } : null;
  }
  async function onPageClick(c: ClickInfo) {
    if (c.doc >= book.sections.length) return;
    selectDocument(c.doc, false); await tick(); // the reader is already looking at this spot: do not scroll the pages away from it
    editors[c.doc]?.revealLine(c.line);
    if (c.image) {
      const found = imageLocation({ doc: c.doc, line: c.line, index: c.image.index });
      const m = found && [...found.text.matchAll(/!\[[^\]]*\]\([^)\s]+\)(?:\{([^}]*)\})?/g)][found.nth];
      imageSel = { doc: c.doc, line: c.line, index: c.image.index, path: c.image.path, attrs: parseAttrs(m?.[1] ?? '') };
    } else imageSel = null;
  }
  function changeImageAt(sel: Sel, change:(a:ImageAttrs)=>ImageAttrs): boolean {
    const found = imageLocation(sel); if (!found) { say('Could not find that image in the Markdown any more.', 'warn'); return false; }
    found.ed.replaceLine(found.line, updateImageInLine(found.text, found.nth, change));
    return true;
  }
  function changeImage(change:(a:ImageAttrs)=>ImageAttrs) {
    if (!imageSel) return;
    if (!changeImageAt(imageSel, change)) { imageSel = null; return; }
    imageSel = { ...imageSel, attrs: change(imageSel.attrs) };
  }
  /** Edits the Markdown of one document as a single undoable change; the pages are then re-derived from it. */
  function editDoc(doc: number, fn: (text: string) => string | null): boolean {
    const ed = editors[doc]; if (!ed) return false;
    const before = ed.getText(); const next = fn(before);
    if (next === null) { say('Could not find that image in the Markdown any more.', 'warn'); return false; }
    ed.applyText(next); return true;
  }
  function removeSelected() {
    if (!imageSel) return;
    if (editDoc(imageSel.doc, t => removeImage(t, imageSel!.line, imageSel!.index))) say('Image removed from the Markdown. The file in artwork/ is kept. Undo (Ctrl+Z) in the editor brings it back.', 'ok');
    imageSel = null;
  }

  // ---- Artwork Library: choose existing artwork or import new files, then insert / replace --------------------------------
  let aLib = $state<null|{mode:'insert'|'replace'|'manage';doc:number;highlight?:string}>(null);
  let aLibNote = $state('');
  function openAL(doc:number, mode:'insert'|'replace'|'manage'='insert', highlight?:string) { aLib = { mode, doc, highlight }; aLibNote = ''; void loadArtwork(); }
  async function alImport(files:File[]) {
    if (artPrefs.scope === 'shared') { await artImport(files); return; }
    if (!root) { aLibNote = 'Open or create a book to import artwork into its artwork/ folder. The sample workspace has two built-in sample pictures.'; return; }
    const paths = await importImages(files); await loadArtwork();
    aLibNote = paths.length ? `Imported ${paths.length} file${paths.length === 1 ? '' : 's'} into artwork/.` : 'Nothing was imported.';
  }
  async function alPick(item:ArtItem) {
    const lib = aLib; if (!lib) return;
    if (lib.mode === 'manage') { aLib = null; return; }
    const local = await pickFor(item); if (!local) return; const path = local.path; aLib = null;
    if (lib.mode === 'insert') {
      const ed = editors[lib.doc]; if (!ed) return;
      selectDocument(lib.doc, false); tab = 'Markdown'; await tick();
      const attrs:ImageAttrs = { width: 60, align: 'center' };
      const line = ed.insertAtCursor(imageMarkdown(path, attrs)); if (!line) return;
      imageSel = { doc: lib.doc, line, index: 0, path, attrs };
      if (scheduler) scheduler.pendingSelection = { doc: lib.doc, line, index: 0 };
      say(`Inserted ${path.split('/').at(-1)} at the cursor. Drag it on the pages to move it; undo with Ctrl+Z.`, 'ok'); return;
    }
    if (!imageSel) return;
    const found = imageLocation(imageSel); if (!found) { say('Could not find that image in the Markdown any more.', 'warn'); return; }
    found.ed.replaceLine(found.line, setImagePath(found.text, found.nth, path));
    imageSel = { ...imageSel, path }; say(`Replaced the artwork with ${path.split('/').at(-1)}; size and formatting were kept.`, 'ok');
  }
  function flipToggle(cur:ImageAttrs['flip'],axis:'h'|'v'):ImageAttrs['flip'] { const h=(cur??'').includes('h')!==(axis==='h'), v=(cur??'').includes('v')!==(axis==='v'); return h&&v?'hv':h?'h':v?'v':undefined; }
  function imageAlt() { if (!imageSel) return ''; const f = imageLocation(imageSel); if (!f) return ''; let i = -1, alt = ''; f.text.replace(IMAGE_RE, (m, a: string) => { i++; if (i === f.nth) alt = a; return m; }); return alt; }
  function changeAlt(alt:string) { if (!imageSel) return; const f = imageLocation(imageSel); if (f) f.ed.replaceLine(f.line, setImageAlt(f.text, f.nth, alt)); }
  /** Selecting a picture's line in the editor also selects the picture, so its Picture Format tools appear. */
  function cursorImage(doc:number, line:number) {
    const ed = editors[doc]; const text = ed?.lineText(line); if (!ed || !text || !/!\[[^\]]*\]\([^)\s]+\)/.test(text)) return;
    let start = line; while (start > 1 && (ed.lineText(start - 1) ?? '').trim() !== '') start--;
    let index = 0; for (let l = start; l < line; l++) index += [...(ed.lineText(l) ?? '').matchAll(IMAGE_RE)].length;
    const m = [...text.matchAll(IMAGE_RE)][0]; if (!m) return;
    imageSel = { doc, line: start, index, path: m[2], attrs: parseAttrs(m[3] ?? '') };
  }
  // Double-click a paragraph on the page to edit its Markdown right there; every keystroke goes into the editor text.
  let blockEdit = $state<null|{doc:number;line:number;text:string}>(null);
  function openBlockEdit(doc:number, line:number) {
    const ed = editors[doc]; if (!ed) return;
    const lines = ed.getText().split('\n'); const end = blockEnd(lines, line);
    blockEdit = { doc, line, text: lines.slice(line - 1, end).join('\n') };
  }
  function blockEdited(text:string) {
    if (!blockEdit) return;
    const { doc, line } = blockEdit; blockEdit = { doc, line, text };
    editDoc(doc, t => { const lines = t.split('\n'); const end = blockEnd(lines, line); return [...lines.slice(0, line - 1), ...text.split('\n'), ...lines.slice(end)].join('\n'); });
  }
  async function onPageAction(a: PageAction) {
    if (a.type === 'edit') { openBlockEdit(a.doc, a.line); return; }
    if (a.type === 'remove') { imageSel = { ...a.sel, path: imageSel?.path ?? '', attrs: {} }; removeSelected(); return; }
    if (a.type === 'resize') {
      if (changeImageAt(a.sel, at => ({ ...at, width: a.width })) && imageSel) imageSel = { ...imageSel, attrs: { ...imageSel.attrs, width: a.width } };
      return;
    }
    if (a.type === 'move') {
      if (a.fixed) { changeImageAt(a.sel, at => ({ ...at, page: a.page || at.page, x: a.x, y: a.y })); return; }
      if (!a.to) return;
      const to = a.to;
      imageSel = null;
      editDoc(a.sel.doc, t => a.to!.doc === a.sel.doc ? moveImage(t, a.sel.line, a.sel.index, to.line, a.after, at => a.side === 'center' ? at : { ...at, align: a.side }) : t);
      if (to.doc !== a.sel.doc) say('Moving an image to another chapter is not supported yet. Cut it and drop it from the Artwork list instead.', 'warn');
      return;
    }
    if (a.type === 'drop') {
      const paths = a.art ? [a.art] : await importImages(a.files.map(f => new File([f.bytes], f.name)));
      if (!paths.length) return;
      const doc = a.to?.doc ?? selected; const line = a.to?.line ?? 1;
      const attrs: ImageAttrs = a.side === 'center' ? { width: 60, align: 'center' } : { width: 40, align: a.side };
      editDoc(doc, t => {
        let text = t, at = line, after = a.after;
        if (!a.to) { at = t.split('\n').length; after = false; }
        for (const p of paths) { text = insertImage(text, at, after, imageMarkdown(p, attrs)); after = true; at = text.split('\n').findIndex(l => l.includes(`](${p})`)) + 1; }
        return text;
      });
      say(`Placed ${paths.join(', ')} in the Markdown. Drag the handles to resize it.`, 'ok');
    }
  }
  let cursorTimer: number | undefined;
  function cursorMoved(doc:number, line:number) {
    clearTimeout(cursorTimer);
    cursorTimer = window.setTimeout(() => { if (previewMode === 'pages' && preview) void scheduler?.reveal({ doc, line }); }, 200);
  }
  async function importImages(files: File[]): Promise<string[]> {
    if (!root) { say('Open or create a book before adding images.', 'warn'); return []; }
    const paths: string[] = [], dups: string[] = [];
    for (const f of files) {
      if (f.size > 20 * 1024 * 1024) { say(`${f.name} is larger than 20 MB and was skipped.`, 'warn'); continue; }
      try { const r = await invoke<{path:string;duplicate:boolean}>('artwork_import', { root, name: f.name, bytes: Array.from(new Uint8Array(await f.arrayBuffer())) }); paths.push(r.path); if (r.duplicate) dups.push(r.path); }
      catch (error) { say(String(error), 'error'); }
    }
    if (paths.length) { say(`Copied into the book: ${paths.join(', ')} (the original files are unchanged).${dups.length ? ` ${dups.length} identical to a picture already in artwork/, so the existing file is used.` : ''}`, 'ok'); void loadArtwork(); }
    return paths;
  }

  onMount(() => {
    void loadRemembered();
    void loadSettings().then(refreshStyles);
    void restoreLastBook();
    let stop: (() => void) | undefined;
    void listen('close-requested', () => { closeAsk = true; }).then(f => { stop = f; }).catch(() => {});
    const onFocus = () => { void checkExternal(); void refreshStyles(); };
    window.addEventListener('focus', onFocus);
    const onHide = () => { if (document.visibilityState === 'hidden') flushWorkspaceState(); };
    document.addEventListener('visibilitychange', onHide); window.addEventListener('pagehide', flushWorkspaceState);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flushWorkspaceState); stop?.(); };
  });
  async function closeSaved() { if (await saveAll()) { closeAsk = false; await invoke('exit_app'); } else closeAsk = false; }
  async function closeDiscard() { await invoke('set_unsaved', { unsaved: false }); await invoke('exit_app'); }

  // ---- PDF export -----------------------------------------------------------------------------------------------------
  // Exports what the preview shows (including unsaved edits) for the whole publication, or for one section. The pages are laid out
  // by Paged.js in a hidden window and written by the system WebView2; see src-tauri/src/pdf_export.rs.
  let exporting = $state<{ stage: string; text: string; kind?: 'pdf' | 'word' } | null>(null);
  let wordPick = $state<Record<number, boolean>>({}), wordToc = $state(false), wordCancelled = false;
  /** The selected printer profile's trim size and margins, so the Word file is set up for the same book. Null for digital use. */
  function wordGeometry() {
    if (print.profileId === 'digital') return undefined;
    const size = layout.pageSize ? PAGE_SIZES[layout.pageSize] : PAGE_SIZES.letter, m = layout.margin ?? 0.75;
    return { trimW: print.trimW ?? size.w, trimH: print.trimH ?? size.h, inside: print.inside ?? m, outside: print.outside ?? m, top: m, bottom: layout.margin !== null ? m : 0.85, mirror: true, profileName: printProfile.name, bleed: printProfile.bleed ?? undefined };
  }
  async function exportPdf(only: number | null = null, printMode = false) {
    if (exporting) return;
    const std = printMode ? printProfile.standard : 'none';
    if (printMode && std === 'none') { say('The selected profile has no print requirements; use the ordinary PDF export.', 'warn'); return; }
    if (printMode && printReady.errors) { say('Print export is blocked until the blocking checks are fixed. A digital PDF can still be exported.', 'warn'); return; }
    const indexes = only === null ? book.sections.map((_, i) => i) : [only];
    if (!indexes.length || indexes.every(i => !(drafts[i] ?? '').trim())) { say('There is nothing to export yet: the publication has no text.', 'warn'); return; }
    let stop: (() => void) | undefined;
    try {
      const title = only === null ? book.title : `${book.title} - ${book.sections[only]?.title ?? 'section'}`;
      let chosen: { path: string; existed: boolean } | null;
      try { chosen = await invoke<{ path: string; existed: boolean } | null>('pdf_export_choose', { suggested: pdfFileName(title), startDir: root || null }); }
      catch (error) { say(`The save dialog failed: ${error}`, 'error'); return; }
      if (!chosen) { say('PDF export cancelled; nothing was written.', 'info'); return; }
      exporting = { stage: 'prepare', text: 'Collecting pictures…' };
      stop = await listen<{ stage: string; message: string }>('pdf-export-progress', (e) => { if (exporting) exporting = { stage: e.payload.stage, text: e.payload.message }; }).catch(() => undefined);
      const refs = [...new Set(indexes.flatMap(i => refsOf(i)))], urls = new Map<string, string>(), missing: string[] = [];
      await Promise.all(refs.map(async (ref) => {
        try {
          if (!root && SAMPLE_ART[ref]) { urls.set(ref, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(SAMPLE_ART[ref])}`); return; }
          if (!root) throw new Error('no book folder');
          urls.set(ref, toDataUrl(await invoke<number[]>('read_image', { root, path: decodePath(ref) }), mimeFor(ref)));
        } catch { missing.push(ref); }
      }));
      const resolve = (p: string) => urls.get(rootRelative(p)) ?? '';
      const body = indexes.map(i => `<section data-doc="${i}" class="${sectionClass(layout, sectionLayouts[i])}">${renderDocument(docText(i), resolve)}</section>`).join('\n');
      if (exporting) exporting = { stage: 'layout', text: 'Laying out every page…' };
      const bleed = printMode ? (printProfile.bleed ?? 0) : 0, edge = bleed, inner = printProfile.bleedGutter ? bleed : 0;
      const printReq = printMode ? { renderedBleedIn: bleed, topIn: edge, bottomIn: edge, outsideIn: edge, insideIn: inner, firstPageRecto: true } : null;
      const outcome = await invoke<ExportOutcome>('pdf_export_run', { request: { body, css: previewCss(bleed), dest: chosen.path, overwrite: chosen.existed, print: printReq } });
      if (outcome.cancelled) say('PDF export cancelled; no file was written or changed.', 'info');
      else say(describeOutcome(outcome, missing) + describePrint(outcome.print, std) + (only !== null ? ' Page numbers start at 1 for a single section.' : ''), missing.length || (outcome.print && (std === 'x4' || std === 'x1a')) ? 'warn' : 'ok');
    } catch (error) { say(`PDF export failed. ${String(error)}`, 'error'); }
    finally { stop?.(); exporting = null; }
  }
  function cancelExport() { if (exporting) { const word = exporting.kind === 'word'; exporting = { kind: exporting.kind, stage: 'cancel', text: 'Cancelling…' }; if (word) wordCancelled = true; else void invoke('pdf_export_cancel'); } }
  // ---- print readiness: the selected printer profile is checked while the book is written (final PDF preflight remains separate) ----
  let printFindings = $state<Finding[]>([]), pendingProfile = $state<string | null>(null);
  let printReady = $derived(readiness(printFindings));
  function measureArtwork() {
    const frame = previewHost?.querySelector('iframe[style*="visibility: visible"]') as HTMLIFrameElement | null, d = frame?.contentDocument;
    const found = new Map<string, { path: string; widthPx: number; heightPx: number; placedWIn: number; placedHIn: number }>();
    if (!d) return found;
    for (const img of d.querySelectorAll<HTMLImageElement>('.pagedjs_page img[data-path]')) {
      if (!img.naturalWidth || !img.offsetWidth) continue; // layout size, unaffected by zoom
      const a = { path: rootRelative(img.dataset.path ?? ''), widthPx: img.naturalWidth, heightPx: img.naturalHeight, placedWIn: img.offsetWidth / 96, placedHIn: img.offsetHeight / 96 };
      const prev = found.get(a.path); if (!prev || a.placedWIn > prev.placedWIn) found.set(a.path, a);
    }
    return found;
  }
  function printSituation() {
    const size = layout.pageSize ? PAGE_SIZES[layout.pageSize] : PAGE_SIZES.letter, m = layout.margin ?? 0.75;
    const known = /Book: (\d+) pages/.exec(bookNote)?.[1] ?? (scopeNote === '' ? /^(\d+) page/.exec(pageInfo)?.[1] : undefined);
    const measured = measureArtwork(), refs = [...new Set(book.sections.flatMap((_, i) => refsOf(i)))];
    const missing = root && artItems.length >= 0 && artLoaded ? refs.filter(r => !artItems.some(a => a.path === r) && !imageIndex.has(decodePath(r))) : [];
    return { pages: known ? Number(known) : null, trimW: print.trimW ?? size.w, trimH: print.trimH ?? size.h, inside: print.inside ?? m, outside: print.outside ?? m, top: m, bottom: layout.margin !== null ? m : 0.85, bleed: printProfile.bleed,
      artwork: [...measured.values(), ...missing.map(path => ({ path, widthPx: 0, heightPx: 0, placedWIn: 1, placedHIn: 1, missing: true }))], fonts: [], blankPages: [] };
  }
  $effect(() => {
    void pageInfo; void bookNote; void print; void layout; void artItems; void drafts.length;
    const profile = printProfile;
    printFindings = untrack(() => evaluate(profile, printSituation()));
  });
  // ---- print guides: drawn only inside the preview pages, never part of the document or any export ----
  let showGuides = $state(false);
  function guidesCss(): string {
    const m = layout.margin ?? 0.75, inside = print.inside ?? m, safe = printProfile.safeMargin;
    return `.pagedjs_page{outline:1px solid rgba(20,20,20,.75);outline-offset:-1px}
.pagedjs_page_content{outline:1px dashed rgba(70,130,180,.95);outline-offset:0}
.pagedjs_page::before{content:"";position:absolute;top:0;bottom:0;width:${inside}in;background:rgba(70,130,180,.14);pointer-events:none;z-index:2147483000}
.pagedjs_right_page::before{left:0}.pagedjs_left_page::before{right:0}
${safe !== null ? `.pagedjs_page::after{content:"";position:absolute;inset:${safe}in;border:1px dashed rgba(200,60,60,.85);pointer-events:none;z-index:2147483000}` : ''}`;
  }
  function applyGuides() {
    for (const f of previewHost?.querySelectorAll('iframe') ?? []) {
      const d = (f as HTMLIFrameElement).contentDocument; if (!d) continue;
      d.getElementById('imprint-guides')?.remove();
      if (!showGuides) continue;
      const st = d.createElement('style'); st.id = 'imprint-guides'; st.textContent = guidesCss(); d.head.appendChild(st);
    }
  }
  $effect(() => { void [showGuides, print, layout, pageInfo, bookNote, printProfile, view]; untrack(() => { applyGuides(); setTimeout(applyGuides, 400); }); });
  /** What a different profile would change in this publication, so the author can confirm before anything is applied. */
  function profileChanges(next: PrinterProfile): string[] {
    const out: string[] = [];
    const size = layout.pageSize ? PAGE_SIZES[layout.pageSize] : PAGE_SIZES.letter, cur = { w: print.trimW ?? size.w, h: print.trimH ?? size.h };
    if (next.trims.length && !next.trims.some(t => Math.abs(t.w - cur.w) < 0.006 && Math.abs(t.h - cur.h) < 0.006)) out.push(`The current trim size ${cur.w} × ${cur.h} in is not supported by ${next.name}; you will need to choose another, which re-flows every page.`);
    if (next.bleed !== (printProfile.bleed ?? null)) out.push(`Bleed changes from ${printProfile.bleed ?? 'none'} to ${next.bleed ?? 'none'} in.`);
    if (next.minGutter !== null && (print.inside ?? layout.margin ?? 0.75) < next.minGutter) out.push(`The inside margin is below ${next.name}'s minimum of ${next.minGutter} in.`);
    if (next.standard !== printProfile.standard) out.push(`Required output changes to ${({ none: 'a digital PDF', print: 'a print PDF', x1a: 'PDF/X-1a:2001', x4: 'PDF/X-4' } as const)[next.standard]}.`);
    return out;
  }
  function setPrint(change: Partial<PrintSettings>) { return applyManifestPatch({ print: { ...print, ...change } }, 'Print settings saved to book.json'); }
  const numOrNull = (v: string) => (v.trim() === '' || !isFinite(Number(v)) ? null : Number(v));
  /** Editable Word export: built from the Markdown and the publication settings (not from the rendered pages). Nothing in the manuscript changes. */
  async function exportWord(indexes: number[]) {
    if (exporting) return;
    if (!indexes.length || indexes.every(i => !(drafts[i] ?? '').trim())) { say('There is nothing to export yet: choose at least one document that has text.', 'warn'); return; }
    wordCancelled = false;
    try {
      const title = indexes.length === book.sections.length ? book.title : `${book.title} - ${indexes.length === 1 ? docName(indexes[0]) : 'selected chapters'}`;
      let chosen: { path: string; existed: boolean } | null;
      try { chosen = await invoke<{ path: string; existed: boolean } | null>('docx_choose', { suggested: pdfFileName(title).replace(/\.pdf$/, '.docx'), startDir: root || null }); }
      catch (error) { say(`The save dialog failed: ${error}`, 'error'); return; }
      if (!chosen) { say('Word export cancelled; nothing was written.', 'info'); return; }
      exporting = { kind: 'word', stage: 'prepare', text: 'Collecting pictures…' };
      const refs = [...new Set(indexes.flatMap(i => refsOf(i)))], images: Record<string, { bytes: Uint8Array; mime: string }> = {};
      await Promise.all(refs.map(async (ref) => { try { if (root) images[ref] = { bytes: Uint8Array.from(await invoke<number[]>('read_image', { root, path: decodePath(ref) })), mime: mimeFor(ref) }; } catch { /* reported as a warning by the exporter */ } }));
      if (wordCancelled) { say('Word export cancelled; no file was written or changed.', 'info'); return; }
      if (exporting) exporting = { kind: 'word', stage: 'build', text: 'Building the Word document…' };
      await new Promise(r => setTimeout(r, 30));
      const result = await buildDocx({ title: book.title, sections: indexes.map(i => ({ title: docName(i), type: book.sections[i].type, markdown: docText(i), columns: sectionLayouts[i].columns, start: sectionLayouts[i].start })), layout, images, includeToc: wordToc, geometry: wordGeometry() });
      if (wordCancelled) { say('Word export cancelled; no file was written or changed.', 'info'); return; }
      if (exporting) exporting = { kind: 'word', stage: 'finish', text: 'Saving the file…' };
      const out = await invoke<{ path: string; bytes: number }>('docx_write', result.bytes, { headers: { 'x-dest': encodeURIComponent(chosen.path), 'x-overwrite': chosen.existed ? '1' : '0' } });
      const kb = out.bytes > 1048576 ? (out.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(out.bytes / 1024)) + ' KB';
      exportNotes = result.warnings;
      say(`Exported ${result.stats.sections} document${result.stats.sections === 1 ? '' : 's'} to Word (${result.stats.paragraphs} paragraphs, ${result.stats.tables} table${result.stats.tables === 1 ? '' : 's'}, ${result.stats.images} picture${result.stats.images === 1 ? '' : 's'}, ${kb}): ${out.path}. ${result.warnings.length} compatibility note${result.warnings.length === 1 ? '' : 's'} are listed in the Publishing center.`, result.warnings.length ? 'warn' : 'ok');
    } catch (error) { say(`Word export failed. ${String(error)}`, 'error'); }
    finally { exporting = null; }
  }
  let exportNotes = $state<string[]>([]);

  async function openPdf(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    try {pdfData=new Uint8Array(await file.arrayBuffer());say('PDF opened.', 'ok');} catch(error){say(String(error), 'error');}
  }

  /** "Draft": a copy of the document being edited (including unsaved text), saved wherever you choose. The manuscript itself is untouched. */
  async function downloadDraft() {
    const text = tab === 'CSS' ? stylesheet : drafts[selected];
    const name = tab === 'CSS' ? 'book.css' : book.sections[selected].path.split('/').at(-1)!;
    try {
      const saved = await invoke<string | null>('export_draft', { name: name.replace(/\.md$/, '') + '-draft' + (tab === 'CSS' ? '.css' : '.md'), content: toDiskText(text, tab === 'CSS' ? eolCss : eols[selected]) });
      if (saved) say(`Draft copy saved to ${saved}. The manuscript was not changed.`, 'ok');
    } catch (error) { say(`Could not save the draft copy: ${error}`, 'error'); }
  }
</script>
<svelte:window onkeydown={onKey}/>

<header class="topbar">
  <div class="brand"><strong class="brand-word">Cindrix Imprint</strong></div>
  <nav class="main-nav" aria-label="Main navigation">
    <button class:active={view==='dashboard'} onclick={()=>view='dashboard'}><LayoutDashboard size={17}/> Dashboard</button>
    <button class:active={view==='library'} onclick={openLibrary}><LibraryBig size={17}/> Library</button>
    <button class:active={view==='workspace'} onclick={()=>view='workspace'}><BookOpen size={17}/> Workspace</button>
    <button class:active={view==='artwork'} onclick={()=>{view='artwork';void loadArtwork();}}><ImageIcon size={17}/> Artwork</button>
    <button class:active={view==='publish'} onclick={()=>view='publish'}><Layers size={17}/> Publishing</button>
    <button class:active={view==='settings'} onclick={()=>view='settings'}><Settings size={17}/> Settings</button>
  </nav>
  {#if view==='workspace'}<div class="header-status"><span class:ready={renderStatus==='Ready'||renderStatus==='Rendered'} class="dot"></span>Paged.js: {renderStatus}</div>{/if}
</header>
{#if creating}
  <section class="new-book" aria-label="Create book">
    <form onsubmit={(event) => { event.preventDefault(); void (collectionMode ? createCollection() : createBook()); }}>
      <h2>{collectionMode ? 'New sample series' : 'New book'}</h2>
      {#if collectionMode}
        <p>Creates 12 sample publication packages in a new sample-series folder. Replace the titles after creation.</p>
        <ul>{#each publicationTitles as name}<li>{name}</li>{/each}</ul>
      {:else}
        <label>Publication preset<select bind:value={preset} onchange={() => { if(preset) {newTitle=preset;newTemplate='starter';} }} disabled={busy}><option value="">Custom book</option>{#each publicationTitles as name}<option value={name}>{name}</option>{/each}</select></label>
        <label>Book title<input required maxlength="160" bind:value={newTitle} disabled={busy}></label>
      {/if}
      <label>Author<input bind:value={newAuthor} disabled={busy}></label>
      {#if !collectionMode}<label>Template<select bind:value={newTemplate} disabled={busy}><option value="starter">Starter</option><option value="blank">Blank</option></select></label>{/if}
      <label>Page size<select bind:value={pageSize} disabled={busy}><option value="letter">US Letter</option><option value="a4">A4</option></select></label>
      <p>Choose a parent folder. A new book folder will be created inside it.</p>
      <div class="toolbar"><button type="submit" disabled={busy || (!collectionMode && !newTitle.trim())}>Choose folder &amp; create</button><button type="button" disabled={busy} onclick={() => creating = false}>Cancel</button></div>
      <p role="status">{message}</p>
    </form>
  </section>
{/if}
{#snippet librarySection()}
      <div class="dashboard-heading"><h2>Publication library</h2><div class="toolbar"><button disabled={busy} onclick={changeLibraryLocation} title="Choose the folder that holds your books" aria-label="Select or change library location"><FolderOpen size={15}/> {library ? 'Change Library Location' : 'Select Library Location'}</button><button disabled={busy} onclick={refreshLibrary} title="Scan the library folder again" aria-label="Refresh library"><RefreshCw size={15}/> Refresh Library</button></div></div>
      {#if libraryNote}<p class="banner error" role="alert">{libraryNote}</p>{/if}
      {#if dialogWait}<p class="banner warn" role="status">{dialogWait} It may have opened behind this window. <button onclick={stopWaiting}>Stop waiting</button></p>{/if}
      {#if scanInfo}<p class="banner" role="status" data-testid="scan-info">{#if scanning}<RefreshCw size={14} class="spin"/>{/if} {scanInfo}</p>{/if}
      {#if library}
        <p class="muted">{library.root}</p>
        <div class="book-grid">{#each library.books as entry (entry.root)}<button disabled={busy} onclick={()=>switchBook(entry.root)}><div class="book-cover"><BookOpen size={30}/><span>CINDRIX IMPRINT</span></div><strong>{entry.title}</strong><span>{entry.rel || 'Book package'} <ChevronRight size={14}/></span></button>{/each}</div>
        {#if !library.books.length && !library.candidates.length}<p class="muted">No Imprint books and no Markdown files were found in this folder.</p>{/if}
        {#if library.candidates.length}
          <h3 class="cand-h">Folders with Markdown that are not Imprint books yet</h3>
          <p class="muted">Nothing is imported automatically and your files are never changed. Choose Import to select the chapters and review pictures first.</p>
          <ul class="cand-list">{#each library.candidates as c (c.root)}<li><span><strong>{c.rel || '(library folder)'}</strong> <span class="muted">{c.mdFiles} Markdown file{c.mdFiles===1?'':'s'}</span></span><button disabled={busy} onclick={()=>startImport(c.root)}>Import…</button></li>{/each}</ul>
        {/if}
        {#each library.warnings as warning}<p class="banner warn"><TriangleAlert size={14}/> {warning}</p>{/each}
      {:else}<div class="empty-library"><LibraryBig size={30}/><p>No library location is set. Select a folder that holds your books.</p><button onclick={changeLibraryLocation}>Select Library Location</button><button onclick={()=>view='workspace'}>Explore sample workspace</button></div>{/if}
{/snippet}
{#if imp}
  <div class="modal-backdrop" role="presentation">
    <div class="modal import" role="dialog" aria-modal="true" aria-label="Import manuscript">
      <h3>Import an existing manuscript</h3>
      <p class="muted">{imp.report.root}</p>
      <p><strong>Your files are not changed.</strong> Imprint adds only <code>book.json</code> and <code>.imprint/book.css</code> to this folder. Chapters and pictures stay where they are.</p>
      <div class="imp-meta"><label>Book title<input bind:value={imp.title} maxlength="160"></label><label>Author<input bind:value={imp.author}></label></div>
      <p class="muted">{imp.picks.filter(p=>p.on).length} of {imp.picks.length} Markdown files selected, in reading order. Use the arrows to reorder. Unselected files are ignored.{#if imp.report.truncated} The folder is very large; only part of it was scanned.{/if}</p>
      <ul class="imp-files">{#each imp.picks as pick, i (pick.path)}
        {@const f = impFile(pick.path)}
        <li class:off={!pick.on}>
          <input type="checkbox" aria-label={`Include ${pick.path}`} bind:checked={pick.on}>
          <div class="imp-main"><input class="imp-title" aria-label={`Title of ${pick.path}`} bind:value={pick.title}><span class="muted">{pick.path} · {f?.words ?? 0} words{#if f?.images.length} · {f.images.length} picture ref{f.images.length===1?'':'s'}{/if}</span>
            {#if f?.overlaps.length}<span class="imp-warn">Looks like a consolidated manuscript: it repeats the chapter titles of {f.overlaps.length} other file{f.overlaps.length===1?'':'s'}. Selecting it together with them would duplicate that text.</span>{/if}</div>
          <div class="imp-order"><button class="icon-btn" aria-label={`Move ${pick.path} up`} disabled={i===0} onclick={()=>movePick(i,-1)}><ArrowUp size={13}/></button><button class="icon-btn" aria-label={`Move ${pick.path} down`} disabled={i===imp.picks.length-1} onclick={()=>movePick(i,1)}><ArrowDown size={13}/></button></div>
        </li>{/each}</ul>
      <div class="imp-report" role="status">
        <p>{imp.report.imageFiles.length} picture file{imp.report.imageFiles.length===1?'':'s'} found in the folder. References are resolved from the Markdown file that uses them.</p>
        {#if impIssues.consolidated.length}<p class="banner warn"><TriangleAlert size={14}/> Selected consolidated file: {impIssues.consolidated.join(', ')}</p>{/if}
        {#if impIssues.missing.length}<p class="banner warn"><TriangleAlert size={14}/> {impIssues.missing.length} picture reference{impIssues.missing.length===1?'':'s'} point to a file that was not found (shown as missing; the import still works): {impIssues.missing.slice(0,6).join('; ')}{impIssues.missing.length>6?'; …':''}</p>{/if}
        {#if impIssues.outside.length}<p class="banner warn"><TriangleAlert size={14}/> {impIssues.outside.length} reference{impIssues.outside.length===1?'':'s'} point outside this folder and are not used: {impIssues.outside.slice(0,4).join('; ')}</p>{/if}
        {#if impIssues.remote}<p class="muted">{impIssues.remote} web picture reference{impIssues.remote===1?'':'s'} are left as they are (Imprint works offline).</p>{/if}
        {#if imp.report.unsupported.length}<p class="muted">Not imported (not Markdown): {imp.report.unsupported.slice(0,8).join(', ')}{imp.report.unsupported.length>8?`, and ${imp.report.unsupported.length-8} more`:''}</p>{/if}
        {#if imp.report.skipped.length}<p class="muted">Skipped: {imp.report.skipped.slice(0,4).join('; ')}</p>{/if}
      </div>
      {#if imp.note}<p class="banner error" role="alert">{imp.note}</p>{/if}
      <div class="toolbar"><button disabled={imp.working} onclick={()=>imp=null}>Cancel</button><button class="primary" disabled={imp.working || !imp.picks.some(p=>p.on)} onclick={confirmImport}>{imp.working?'Importing…':'Import and open'}</button></div>
    </div>
  </div>
{/if}
{#if view==='library'}
  <main class="dashboard"><div class="dashboard-inner"><div class="eyebrow">YOUR BOOKS</div><h1>Library</h1>{@render librarySection()}</div></main>
{:else if view==='dashboard'}
  <main class="dashboard">
    <div class="dashboard-inner">
      <div class="eyebrow">PUBLICATION STUDIO</div>
      <h1>Your publishing workspace</h1>
      <p class="lede">Create, organize and produce your books from one place.</p>
      <div class="action-grid">
        <button disabled={busy} onclick={()=>{collectionMode=false;creating=true;}}><Plus size={26}/><strong>New book</strong><span>Start a publication from a template</span></button>
        <button disabled={busy} onclick={()=>{collectionMode=true;creating=true;}}><LibraryBig size={26}/><strong>New collection</strong><span>Create a sample series of 12 books</span></button>
        <button disabled={busy} onclick={openBook}><FolderOpen size={26}/><strong>Open book</strong><span>Continue an existing book package</span></button>
        <button disabled={busy} onclick={openLibrary}><BookOpen size={26}/><strong>Open Library</strong><span>Show the books in your library</span></button>
        <button disabled={busy} onclick={importFolder}><FolderOpen size={26}/><strong>Import manuscript folder</strong><span>Use Markdown chapters and pictures where they already are</span></button>
        <button disabled={busy} onclick={importFile}><FilePlus size={26}/><strong>Open Markdown file</strong><span>Open a single .md file from any folder</span></button>
      </div>
      {#if dialogWait}<p class="banner warn" role="status">{dialogWait} It may have opened behind this window. <button onclick={stopWaiting}>Stop waiting</button></p>{/if}
      {@render librarySection()}
    </div>
  </main>
{:else if view==='artwork'}
  <main class="dashboard"><div class="art-view"><div class="eyebrow">MEDIA</div><h1>Artwork Library</h1>
    <ArtworkLibrary items={artPrefs.scope==='shared'?sharedItems:artItems} scope={artPrefs.scope} hasShared={!!appSettings.sharedArtworkDir} prefs={artPrefs} usage={artUsage} missing={artMissing} mode="browse" thumb={artThumb} note={artNote} canImport={artPrefs.scope==='shared'||!!root}
      onscope={(sc)=>setArtPrefs({scope:sc})} onprefs={setArtPrefs} onpick={()=>{}} onimport={(f)=>void artImport(f)} ondelete={askDelete} onreplace={(i)=>replaceFrom=i} oncategory={(i,c)=>void setCategory(i,c)}/>
  </div></main>
{:else if view==='settings'}
  <main class="dashboard"><div class="dashboard-inner"><div class="eyebrow">CONFIGURATION</div><h1>Settings</h1><p class="lede">{book.title}</p>
  <div class="publish-grid">
    <section><h2>Publication layout</h2><p class="muted">Saved in this publication's book.json. The preview updates at once.</p>
      <label>Columns<select value={String(layout.columns)} onchange={(e)=>void setLayout({columns:Number(e.currentTarget.value)===2?2:1})}><option value="1">One column</option><option value="2">Two columns</option></select></label>
      <label>Column spacing<select value={layout.columnGap} onchange={(e)=>void setLayout({columnGap:e.currentTarget.value})}>{#each ['0.15in','0.2in','0.25in','0.3in','0.4in','0.5in'] as g}<option value={g}>{g}</option>{/each}</select></label>
      <label class="check"><input type="checkbox" checked={layout.columnRule} onchange={(e)=>void setLayout({columnRule:e.currentTarget.checked})}> Line between columns</label>
      <label>Chapters start<select value={layout.chapterStart} onchange={(e)=>void setLayout({chapterStart:e.currentTarget.value==='continuous'?'continuous':'page'})}><option value="page">On a new page</option><option value="continuous">Directly after the previous chapter</option></select></label>
    </section>
    <section><h2>Documents</h2><p class="muted">Override the publication layout for one document. A one-column document in a two-column publication spans both columns.</p>
      {#each book.sections as section, i}
        <div class="doc-layout"><strong>{section.title || section.path.split('/').at(-1)}</strong>
          <label>Columns<select value={String(section.columns ?? '')} onchange={(e)=>void setSectionLayout(i, e.currentTarget.value===''?null:(Number(e.currentTarget.value)===2?2:1), section.start ?? 'default')}><option value="">Publication default</option><option value="1">One column</option><option value="2">Two columns</option></select></label>
          <label>Start<select value={section.start ?? 'default'} onchange={(e)=>void setSectionLayout(i, section.columns ?? null, e.currentTarget.value as 'page'|'continuous'|'default')}><option value="default">Publication default</option><option value="page">New page</option><option value="continuous">Continue</option></select></label>
        </div>
      {/each}
    </section>
    <section><h2>Stylesheet</h2><p class="muted">The built-in stylesheet is the base. A library stylesheet replaces it for this publication; your own book.css is always applied on top. Only the file name is saved in book.json.</p>
      <label>Base stylesheet<select value={chosenLibraryStyle() ?? ''} onchange={(e)=>void chooseStylesheet(e.currentTarget.value)}><option value="">Built-in default</option>{#each libraryStyles as st}<option value={st.name}>{st.name}</option>{/each}{#if chosenLibraryStyle() && !libraryStyles.some(x=>x.name===chosenLibraryStyle())}<option value={chosenLibraryStyle()}>{chosenLibraryStyle()} (not found)</option>{/if}</select></label>
      {#if styleNote}<p class="banner warn"><TriangleAlert size={14}/> {styleNote}</p>{/if}
      <button onclick={()=>{tab='CSS';selectDocument(-1);view='workspace';}}>Edit this publication's own stylesheet (book.css)</button>
    </section>
    <section><h2>Stylesheet library</h2><p class="muted">Choose a folder of reusable .css files. They appear in the list above and are found again whenever you refresh or return to the app.</p>
      <p class="muted">{appSettings.stylesheetDir ?? 'No folder chosen'}</p>
      <div class="toolbar"><button onclick={chooseStyleFolder}><FolderOpen size={15}/> Choose folder</button><button disabled={!appSettings.stylesheetDir} onclick={()=>void refreshStyles()}><RefreshCw size={15}/> Refresh</button><button disabled={!appSettings.stylesheetDir} onclick={clearStyleFolder}>Clear</button></div>
      {#if libraryStyles.length}<ul class="muted">{#each libraryStyles as st}<li>{st.name}</li>{/each}</ul>{:else if appSettings.stylesheetDir}<p class="muted">No .css files found in that folder.</p>{/if}
    </section>
    <section><h2>Artwork storage</h2><p class="muted">Each publication keeps its own pictures in its artwork/ folder, so it stays complete when moved to another computer. Optionally choose a shared folder of reusable pictures (logos, maps, decorations); a picture is copied into the publication when you use it.</p>
      <p class="muted">{appSettings.sharedArtworkDir ?? 'No shared folder chosen'}</p>
      <div class="toolbar"><button onclick={chooseSharedFolder}><FolderOpen size={15}/> Choose shared folder</button><button disabled={!appSettings.sharedArtworkDir} onclick={clearSharedFolder}>Clear</button></div>
    </section>
    <section><h2>Application defaults</h2><p class="muted">Used by publications that have no layout of their own.</p>
      <label>Columns<select value={String(parseLayout(appSettings.defaultLayout).columns)} onchange={(e)=>void saveDefaultLayout({columns:Number(e.currentTarget.value)===2?2:1})}><option value="1">One column</option><option value="2">Two columns</option></select></label>
      <label>Chapters start<select value={parseLayout(appSettings.defaultLayout).chapterStart} onchange={(e)=>void saveDefaultLayout({chapterStart:e.currentTarget.value==='continuous'?'continuous':'page'})}><option value="page">On a new page</option><option value="continuous">Directly after the previous chapter</option></select></label>
    </section>
    <section><h2>Workspace</h2><p class="muted">Open documents, cursor positions, preview position, zoom and panel sizes are remembered automatically in the app's settings folder, apart from your manuscripts.</p>
      <button onclick={forgetWorkspace}>Forget remembered positions</button>
    </section>
  </div></div></main>
{:else if view==='publish'}
  <main class="dashboard"><div class="dashboard-inner"><div class="eyebrow">OUTPUT &amp; VALIDATION</div><h1>Publishing center</h1><p class="lede">{book.title} · {book.sections.length} sections</p>
  <div class="publish-grid">
    <section><h2>Rendering engine</h2><p>Paged.js: {renderStatus}</p><p class="muted">Open the live preview to initialize and compose the publication.</p><button onclick={()=>{view='workspace';refreshPreview();}}>Render preview</button></section>
    <section><h2>Publication checks</h2><p>Checks the saved book package on disk.</p><button disabled={!root||busy} onclick={validateBook}>Validate book</button></section>
    <section><h2>PDF output</h2><p>Writes the pages exactly as the live preview lays them out (including unsaved edits) to a PDF file. Works offline. Existing PDFs can be opened in the PDF viewer.</p><div class="toolbar"><button class="primary" disabled={!!exporting} onclick={()=>exportPdf()}>Export PDF</button><button disabled={!!exporting||!book.sections.length} title="Exports the section open in the editor on its own; page numbers start at 1" onclick={()=>exportPdf(selected)}>Export current section</button></div></section>
    <section><h2>Print production</h2><p>Choose the printer or platform this book is for. The book is checked against that printer's published requirements while you write; the final PDF check remains separate. Digital distribution applies no printer rules.</p>
      <label>Printer profile <select aria-label="Printer profile" value={print.profileId} onchange={(e)=>{ const id=e.currentTarget.value; const next=effectiveProfile(profileById(id), DEFAULT_PRINT); const ch=profileChanges(next); if(ch.length){ pendingProfile=id; } else { void setPrint({profileId:id}); } e.currentTarget.value=print.profileId; }}>{#each BUILT_IN_PROFILES as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
      {#if pendingProfile}{@const next=profileById(pendingProfile)}<div class="banner warn" role="alert"><div><strong>Change to {next.name}?</strong><ul>{#each profileChanges(effectiveProfile(next, DEFAULT_PRINT)) as c}<li>{c}</li>{/each}</ul><p>Your manuscript text is not changed.</p></div><div class="toolbar"><button class="primary" onclick={()=>{const id=pendingProfile!; pendingProfile=null; void setPrint({profileId:id, bleed:null, minPpi:null, maxInk:null});}}>Apply profile</button><button onclick={()=>pendingProfile=null}>Keep current</button></div></div>{/if}
      {#if print.profileId !== 'digital'}
        <details open><summary>Publication settings (overrides; the profile itself is not modified)</summary>
          <div class="grid2"><label>Trim width (in)<input type="number" step="0.01" min="2" max="20" value={print.trimW ?? ''} onchange={(e)=>void setPrint({trimW:numOrNull(e.currentTarget.value)})}/></label><label>Trim height (in)<input type="number" step="0.01" min="2" max="30" value={print.trimH ?? ''} onchange={(e)=>void setPrint({trimH:numOrNull(e.currentTarget.value)})}/></label>
          <label>Inside margin (in)<input type="number" step="0.025" min="0" max="3" value={print.inside ?? ''} onchange={(e)=>void setPrint({inside:numOrNull(e.currentTarget.value)})}/></label><label>Outside margin (in)<input type="number" step="0.025" min="0" max="3" value={print.outside ?? ''} onchange={(e)=>void setPrint({outside:numOrNull(e.currentTarget.value)})}/></label>
          <label>Bleed (in, blank = profile)<input type="number" step="0.005" min="0" max="1" value={print.bleed ?? ''} onchange={(e)=>void setPrint({bleed:numOrNull(e.currentTarget.value)})}/></label><label>Minimum artwork ppi (blank = profile)<input type="number" step="1" min="36" max="1200" value={print.minPpi ?? ''} onchange={(e)=>void setPrint({minPpi:numOrNull(e.currentTarget.value)})}/></label></div></details>
        <div class="print-summary" role="status" aria-live="polite"><strong>Print readiness:</strong> {printReady.errors} blocking, {printReady.warnings} warning{printReady.warnings===1?'':'s'}, {printReady.pending} awaiting the final PDF check, {printReady.unverifiable} not verifiable yet, {printReady.ok} passed.</div>
        <label><input type="checkbox" aria-label="Show print guides in the preview" bind:checked={showGuides}/> Show print guides in the preview (trim edge, margins, binding gutter{printProfile.safeMargin!==null?', safe area':''}). The preview is drawn at trim size, so bleed is not shown there; guides are never exported.</label>
        <ul class="findings" aria-label="Print readiness checks">{#each printFindings as f (f.id + (f.where ?? '') + f.message)}<li class={'finding ' + f.level}><span class="badge">{({ok:'Passed',warn:'Warning',error:'Blocking',pending:'Awaiting PDF',unverifiable:'Cannot verify'} as const)[f.level]}</span> {f.message}{#if f.fix} <em>{f.fix}</em>{/if}</li>{/each}</ul>
        {#if printProfile.notes.length || printProfile.sources.length}<details><summary>About this profile</summary><ul>{#each printProfile.notes as n}<li>{n}</li>{/each}</ul>{#each printProfile.sources as src}<p class="muted">Source: {src.url} (checked {src.verified}{src.note ? ', ' + src.note : ''})</p>{/each}</details>{/if}
        {#if printProfile.standard==='x1a'||printProfile.standard==='x4'||printProfile.color==='cmyk'||printProfile.maxInk!==null||printProfile.blackTextPt!==null}<div class="banner warn" role="note"><div><strong>External conversion or verification needed.</strong> Imprint writes RGB PDFs with trim and bleed boxes. This profile also asks for {[printProfile.standard==='x1a'?'PDF/X-1a:2001':printProfile.standard==='x4'?'PDF/X-4':'', printProfile.color==='cmyk'?'CMYK colour':'', printProfile.maxInk!==null?`an ink limit of ${printProfile.maxInk}%`:'', printProfile.blackTextPt!==null?'pure-black small text':''].filter(Boolean).join(', ')}. Convert the exported PDF with a tool that supports it and check it with the printer's own file check; Imprint does not claim these are met.</div></div>{/if}
        <div class="toolbar"><button class="primary" disabled={!!exporting||printReady.errors>0||printProfile.standard==='none'} title={printReady.errors ? 'Blocked: fix the blocking checks above first.' : 'Writes the PDF at trim size plus bleed with trim and bleed boxes. Colours stay RGB; PDF/X conversion is external.'} onclick={()=>exportPdf(null,true)}>Export print PDF (trim and bleed boxes)</button></div>
      {/if}</section>
    <section><h2>Word document (.docx)</h2><p>Writes an editable Microsoft Word file from your Markdown: headings, lists, tables, pictures, breaks, columns, headers, page numbers and styles. Microsoft Word is not needed to create it. Word paginates differently from the preview, and anything that cannot be carried over is listed below.</p>
      <div class="word-pick" role="group" aria-label="Documents to export to Word">{#each book.sections as sec, i (sec.path)}<label><input type="checkbox" checked={wordPick[i] !== false} onchange={(e)=>wordPick={...wordPick,[i]:(e.currentTarget as HTMLInputElement).checked}}/> {docName(i)}</label>{/each}</div>
      <label><input type="checkbox" bind:checked={wordToc}/> Include an updateable table of contents</label>
      <div class="toolbar"><button class="primary" disabled={!!exporting||!book.sections.length} onclick={()=>exportWord(book.sections.map((_,i)=>i).filter(i=>wordPick[i]!==false))}>Export selected to Word</button><button disabled={!!exporting||!book.sections.length} title="Exports the document open in the editor on its own" onclick={()=>exportWord([selected])}>Export current chapter</button></div>
      {#if exportNotes.length}<div class="banner warn" role="status"><ul>{#each exportNotes as n}<li>{n}</li>{/each}</ul></div>{/if}</section>
  </div></div></main>
{/if}
<div class="workspace-shell" hidden={view!=='workspace'}>
<div class="workspace-toolbar"><div class="toolbar"><button aria-label="Toggle library" aria-pressed={sidebar} onclick={()=>sidebar=!sidebar}><PanelLeft size={17}/></button><strong>{book.title}</strong><span class="muted">/ Manuscript</span></div><div class="toolbar"><button disabled={saving} title={root?'Save current document (Ctrl+S)':'The bundled sample cannot be saved - create or open a book'} aria-label="Save current document" onclick={saveCurrent}><Save size={16}/> Save</button><button disabled={saving} title={root?'Save all modified documents (Ctrl+Shift+S)':'The bundled sample cannot be saved - create or open a book'} aria-label="Save all modified documents" onclick={saveAll}><SaveAll size={16}/> Save All{dirtyDocs.length?` (${dirtyDocs.length})`:''}</button><button title="Save a copy of this document, including unsaved text, to a file you choose" aria-label="Save a draft copy" onclick={downloadDraft}><FileDown size={16}/> Draft</button><button class="primary" disabled={!!exporting} title="Write the publication to a PDF file" aria-label="Export PDF" onclick={()=>exportPdf()}>Export PDF</button><button title="Refresh the page preview now (it also updates by itself while you type)" aria-label="Refresh page preview" onclick={refreshPreview}><RefreshCw size={16}/> Render</button><button aria-label="Toggle preview" aria-pressed={preview} onclick={()=>preview=!preview}><PanelRight size={17}/></button></div></div>
<div class="workspace">
  {#if sidebar}
    <aside class="library">
      <div class="section-label">BOOK LIBRARY</div>
      <label for="book">Current book</label>
      <div class="toolbar">
        <button class="icon-btn" disabled={busy} title="Open Library" aria-label="Open Library" onclick={openLibrary}><LibraryBig size={16}/></button>
        <button class="icon-btn" disabled={busy} title="Select or change library location" aria-label="Select or change library location" onclick={changeLibraryLocation}><FolderOpen size={16}/></button>
        <button class="icon-btn" disabled={busy} title="Refresh library" aria-label="Refresh library" onclick={refreshLibrary}><RefreshCw size={16}/></button>
      </div>
      {#if library}
        <p class="muted">{library.root}</p>
        <select id="book" disabled={busy} value={library.books.some(b => b.root===root) ? root : ''} onchange={(event) => { const target=event.currentTarget; const chosen=target.value; target.value=library?.books.some(b=>b.root===root)?root:''; void switchBook(chosen); }}>
          <option value="">{library.books.length ? 'Select a book' : 'No valid books found'}</option>
          {#each library.books as entry (entry.root)}<option value={entry.root}>{entry.title}</option>{/each}
        </select>
        {#each library.warnings as warning}<p class="muted">{warning}</p>{/each}
      {:else}
        <select id="book"><option>{book.title}</option></select>
      {/if}
      <div class="section-label nav-head"><span>MANUSCRIPT</span>
        <span class="nav-actions">
          <button class="icon-btn" title="Add chapter" aria-label="Add chapter" disabled={busy||saving} onclick={()=>openDialog('chapter')}><FilePlus size={15}/></button>
          <button class="icon-btn" title="Add section (front matter, appendix, back matter)" aria-label="Add section" disabled={busy||saving} onclick={()=>openDialog('section')}><FolderPlus size={15}/></button>
          <button class="icon-btn" title="Validate book" aria-label="Validate book" disabled={busy||!root} onclick={validateBook}><TriangleAlert size={15}/></button>
        </span>
      </div>
      {#if !root}<p class="muted">Open or create a book to add, rename, reorder or remove chapters.</p>{/if}
      <ul class="nav-list">
      {#each book.sections as section, i (section.path)}
        <li class="nav-row" class:active={selected === i && tab === 'Markdown'} class:drop={dragOver===i && dragFrom!==i} draggable={!!root && !busy} ondragstart={(e)=>onDragStart(e,i)} ondragover={(e)=>onDragOver(e,i)} ondragleave={()=>dragOver=null} ondrop={(e)=>onDrop(e,i)} ondragend={()=>{dragFrom=null;dragOver=null;}}>
          {#if root}<span class="grip" aria-hidden="true"><GripVertical size={14}/></span>{/if}
          <button class="tree" onclick={() => selectDocument(i)}><FileText size={15}/><span class="label">{section.title || section.path.split('/').at(-1)}</span>{#if documentDirty(i)}<span class="dirty-dot" title="Unsaved changes" aria-label="Unsaved changes">●</span>{/if}</button>
          {#if root}
            <span class="row-actions">
              <button class="icon-btn" title="Rename" aria-label={`Rename ${docName(i)}`} disabled={busy||saving} onclick={()=>openDialog('rename',i)}><Pencil size={13}/></button>
              <button class="icon-btn" title="Move up" aria-label={`Move ${docName(i)} up`} disabled={busy||saving||i===0} onclick={()=>manage('up',i)}><ArrowUp size={13}/></button>
              <button class="icon-btn" title="Move down" aria-label={`Move ${docName(i)} down`} disabled={busy||saving||i===book.sections.length-1} onclick={()=>manage('down',i)}><ArrowDown size={13}/></button>
              <button class="icon-btn danger" title="Remove from publication (keeps the file)" aria-label={`Remove ${docName(i)} from publication`} disabled={busy||saving||book.sections.length===1} onclick={()=>manage('remove',i)}><Trash2 size={13}/></button>
            </span>
          {/if}
        </li>
      {/each}
      </ul>
      <div class="section-label">ARTWORK</div>
      <button class="tree" aria-label="Open the Artwork Library" onclick={()=>{view='artwork';void loadArtwork();}}><ImageIcon size={15}/><span class="label">Artwork Library…</span></button>
      <div class="section-label">PRESENTATION</div>
      <button class="tree" class:active={tab === 'CSS'} onclick={() => selectDocument(-1)}>◈ Book stylesheet{#if documentDirty(-1)}<span class="dirty-dot" title="Unsaved changes" aria-label="Unsaved changes">●</span>{/if}</button>
      <p class="muted">{root || "Bundled sample · open a book folder"}</p>
    </aside>
  {/if}
  <main class="editor">
    <div class="panel-header"><div><small>WORKSPACE</small><h1>{tab === 'CSS' ? 'Book stylesheet' : book.sections[selected].path.split('/').at(-1)}</h1></div><span class="status" class:unsaved={dirty}>{dirty ? `${dirtyDocs.length} unsaved` : 'All saved'}</span></div>
    {#if manifestChanged}<div class="banner warn" role="alert"><TriangleAlert size={14}/> book.json changed outside Imprint. <button onclick={reloadBook}>Reload book</button></div>{/if}
    {#each conflicts as path (path)}<div class="banner error" role="alert"><TriangleAlert size={14}/> {path} changed on disk and you have unsaved edits. Saving is blocked to protect the other changes. <button onclick={()=>reloadDocument(conflictIndex(path))}>Reload from disk (discard my edits)</button></div>{/each}
    <nav class="tabs document-tabs" aria-label="Open documents">
      {#each openTabs as index (index)}
        <div class="document-tab" class:active={(tab==='CSS'?-1:selected)===index}>
          <button onclick={()=>selectDocument(index)}>{index===-1?'book.css':book.sections[index].title||book.sections[index].path.split('/').at(-1)}{#if documentDirty(index)}<span class="dirty-dot" aria-label="Unsaved changes"> ●</span>{/if}</button>
          <button aria-label="Close document tab" disabled={openTabs.length===1} onclick={()=>closeDocument(index)}>×</button>
        </div>
      {/each}
      <button onclick={()=>selectDocument(-1)}>+ CSS</button>
    </nav>
    {#key session}
      {#each book.sections as section,index (section.path)}
        <div class="editor-slot" hidden={tab!=='Markdown'||selected!==index}>
          <SourceEditor bind:this={editors[index]} mode="Markdown" value={drafts[index]} disabled={false} restore={docStates[section.path]} onstate={st=>{docStates[section.path]=st;scheduleWorkspaceSave();}} onchange={value=>drafts[index]=value} oncursor={line=>{if(selected===index&&tab==='Markdown'){cursorMoved(index,line);cursorImage(index,line);}}} {importImages} {layout} sectionColumns={sectionLayouts[index]?.columns ?? null} onlayout={p=>void setLayout(p)} onsection={c=>void setSectionLayout(index,c,sectionLayouts[index]?.start ?? 'default')} onartwork={()=>openAL(index,'insert')}/>
        </div>
      {/each}
      <div class="editor-slot" hidden={tab!=='CSS'}><SourceEditor bind:this={cssEditor} mode="CSS" value={stylesheet} disabled={false} restore={docStates['book.css']} onstate={st=>{docStates['book.css']=st;scheduleWorkspaceSave();}} onchange={value=>stylesheet=value}/></div>
    {/key}
    <footer>{tab === 'Markdown' ? drafts[selected].length : stylesheet.length} characters · {tab==='Markdown' ? drafts[selected].trim().split(/\s+/).filter(Boolean).length : 0} words · {root ? "Ctrl+S saves this document, Ctrl+Shift+S saves all." : "Sample drafts are in memory only."}</footer>
  </main>
  {#if preview}
    <aside class="preview">
      <div class="panel-header"><div><small>PUBLICATION</small><h2>{previewMode==='pages'?'Page preview':'PDF viewer'}</h2></div>
        <div class="toolbar seg" role="tablist" aria-label="Preview mode">
          <button role="tab" aria-selected={previewMode==='pages'} class:active={previewMode==='pages'} onclick={()=>previewMode='pages'}>Pages</button>
          <button role="tab" aria-selected={previewMode==='pdf'} class:active={previewMode==='pdf'} onclick={()=>previewMode='pdf'}>PDF viewer</button>
        </div>
        {#if previewMode==='pdf'}<label class="file-button">Open PDF<input type="file" accept="application/pdf" onchange={openPdf}></label>{/if}
      </div>
      {#if previewMode==='pages'}
        <div class="preview-zoom toolbar" aria-label="Page display zoom">
          <button class:active={zoomMode==='width'} onclick={()=>zoomMode='width'}>Fit Width</button>
          <button class:active={zoomMode==='page'} onclick={()=>zoomMode='page'}>Fit Page</button>
          <label>Zoom <select aria-label="Page zoom" value={typeof zoomMode==='number'?String(zoomMode):''} onchange={e=>{if(e.currentTarget.value)zoomMode=Number(e.currentTarget.value);}}>
            <option value="" disabled>Auto</option>{#each [50,75,100,125,150,200] as z}<option value={z}>{z}%</option>{/each}
          </select></label>
        </div>
        {#if imageSel}
          <div class="image-tools" role="group" aria-label="Picture Format">
            <strong title={imageSel.path}>Picture Format: {imageSel.path.split('/').at(-1)}</strong>
            <label>Width <input type="range" min="10" max="100" step="5" value={imageSel.attrs.width ?? 100} oninput={(e)=>changeImage(a=>({...a,width:Number(e.currentTarget.value)}))}> {imageSel.attrs.width ?? 100}%</label>
            <span class="toolbar">
              {#each ['left','center','right','none'] as al}<button class="icon-btn" class:active={(imageSel.attrs.align ?? 'none')===al} title={`Align ${al}`} aria-label={`Align ${al}`} onclick={()=>changeImage(a=>({...a,align:al as ImageAttrs['align']}))}>{al==='left'?'⟸':al==='right'?'⟹':al==='center'?'⟺':'∅'}</button>{/each}
              <label class="check"><input type="checkbox" checked={imageSel.attrs.wrap!==false} onchange={(e)=>changeImage(a=>({...a,wrap:e.currentTarget.checked}))}> Wrap text</label>
              <button class="icon-btn" title="Rotate 90°" aria-label="Rotate 90 degrees" onclick={()=>changeImage(a=>({...a,rotate:(((a.rotate??0)+90)%360) as 0}))}><RotateCw size={14}/></button>
            </span>
            <label>Spacing <input type="number" min="0" max="80" value={imageSel.attrs.space ?? 8} onchange={(e)=>changeImage(a=>({...a,space:Math.max(0,Math.min(80,Number(e.currentTarget.value)||0))}))}> px</label>
            <label>Anchor <select value={imageSel.attrs.page?'page':'text'} onchange={(e)=>changeImage(a=>e.currentTarget.value==='page'?{...a,page:a.page??1,x:a.x??10,y:a.y??10}:{...a,page:undefined,x:undefined,y:undefined})}><option value="text">With text</option><option value="page">Fixed page</option></select></label>
            {#if imageSel.attrs.page}<label>Page <input type="number" min="1" max="999" value={imageSel.attrs.page} onchange={(e)=>changeImage(a=>({...a,page:Math.max(1,Number(e.currentTarget.value)||1)}))}></label>{/if}
            <span class="toolbar crop">Crop %
              {#each ['top','right','bottom','left'] as side, k}<label>{side[0].toUpperCase()}<input type="number" min="0" max="80" value={(imageSel.attrs.crop??[0,0,0,0])[k]} onchange={(e)=>changeImage(a=>{const c=[...(a.crop??[0,0,0,0])] as [number,number,number,number];c[k]=Math.max(0,Math.min(80,Number(e.currentTarget.value)||0));return {...a,crop:c};})}></label>{/each}
            </span>
            <label>Placement <select aria-label="Picture placement" value={imageSel.attrs.span ?? 'column'} onchange={(e)=>changeImage(a=>({...a,span:e.currentTarget.value==='column'?undefined:e.currentTarget.value as 'all'|'page'}))}><option value="column">In column</option><option value="all">Full width</option><option value="page">Full page</option></select></label>
            <span class="toolbar">
              <button class="icon-btn" class:active={(imageSel.attrs.flip??'').includes('h')} title="Flip horizontally" aria-label="Flip horizontal" onclick={()=>changeImage(a=>({...a,flip:flipToggle(a.flip,'h')}))}>⇋</button>
              <button class="icon-btn" class:active={(imageSel.attrs.flip??'').includes('v')} title="Flip vertically" aria-label="Flip vertical" onclick={()=>changeImage(a=>({...a,flip:flipToggle(a.flip,'v')}))}>⇅</button>
              <label class="check"><input type="checkbox" aria-label="Picture border" checked={!!imageSel.attrs.border} onchange={(e)=>changeImage(a=>({...a,border:e.currentTarget.checked?[a.border?.[0]??2,a.border?.[1]??'#3d5f80']:undefined}))}> Border</label>
              {#if imageSel.attrs.border}<input type="number" aria-label="Border thickness" min="1" max="20" style="width:52px" value={imageSel.attrs.border[0]} onchange={(e)=>changeImage(a=>({...a,border:[Math.max(1,Math.min(20,Number(e.currentTarget.value)||1)),a.border?.[1]??'#3d5f80']}))}><input type="color" aria-label="Border colour" value={imageSel.attrs.border[1].length===7?imageSel.attrs.border[1]:'#3d5f80'} onchange={(e)=>changeImage(a=>({...a,border:[a.border?.[0]??2,e.currentTarget.value]}))}>{/if}
              <label class="check"><input type="checkbox" aria-label="Rounded corners" checked={!!imageSel.attrs.radius} onchange={(e)=>changeImage(a=>({...a,radius:e.currentTarget.checked?10:undefined}))}> Rounded</label>
            </span>
            <label>Caption <input type="text" aria-label="Caption" size="16" value={imageSel.attrs.caption ?? ''} onchange={(e)=>changeImage(a=>({...a,caption:e.currentTarget.value.trim()||undefined}))}></label>
            <label>Alt text <input type="text" aria-label="Alternative text" size="16" value={imageAlt()} onchange={(e)=>changeAlt(e.currentTarget.value)}></label>
            <button title="Choose different artwork; size and formatting are kept" aria-label="Replace artwork" onclick={()=>openAL(imageSel!.doc,'replace',imageSel!.path)}>Replace…</button>
            <button title="Show this file in the Artwork Library" aria-label="Locate in Artwork Library" onclick={()=>openAL(imageSel!.doc,'manage',imageSel!.path)}>Locate</button>
            <button title="Back to the proportional full-column size" aria-label="Reset size" onclick={()=>changeImage(a=>({...a,width:undefined}))}>Reset size</button>
            <span class="muted" title="Height follows the width so the picture is never distorted">Aspect ratio locked</span>
            <button title="Remove every format setting" aria-label="Reset formatting" onclick={()=>changeImage(()=>({}))}>Reset</button><button class="danger" onclick={removeSelected} title="Remove from the Markdown (the file stays in artwork/)">Remove</button><button onclick={()=>imageSel=null}>Close</button>
          </div>
        {/if}
        {#if blockEdit}
          <div class="block-edit" role="group" aria-label="Edit paragraph"><textarea rows="4" value={blockEdit.text} oninput={(e)=>blockEdited(e.currentTarget.value)} onkeydown={(e)=>{if(e.key==='Escape')blockEdit=null;}}></textarea><button onclick={()=>blockEdit=null}>Done</button></div>
        {/if}
        {#if pageError}<div class="banner error" role="alert"><TriangleAlert size={14}/> <span>The page preview could not be rendered: {pageError}</span> <button onclick={refreshPreview}>Try again</button></div>{/if}
        <div class="page-host" bind:this={previewHost}></div>
        <div class="page-info" role="status"><span>{pageInfo ? pageInfo + scopeNote + scopeWhy + (bookNote ? ' · ' + bookNote : '') : 'Pages update as you type. Use Export PDF to write these pages to a PDF file.'}</span>
          <label class="scope" title="Long books are previewed one chapter at a time; page numbers are continuous across the book."> Preview <select bind:value={scopeMode} aria-label="Preview scope"><option value="auto">Auto</option><option value="book">Whole book</option><option value="chapter">Active chapter</option></select></label></div>
      {:else if pdfData}
        {#key pdfData}<PdfViewer data={pdfData}/>{/key}
      {:else}
        <div class="preview-empty"><div class="paper"><span>IMPRINT</span><strong>PDF<br>VIEWER</strong><hr><p>Open an existing PDF to inspect its pages.</p></div><p class="banner">Export PDF writes your manuscript to a PDF file. The Pages tab shows a live preview of it.</p></div>
      {/if}
    </aside>
  {/if}
</div>

</div>
<div class="app-status {messageKind}" role="status"><span>{renderStatus==='Rendering'?'Rendering…':busy?'Working…':saving?'Saving…':dirty?'Unsaved changes':'Ready'}</span><span class="msg">{message}</span></div>
{#if exporting}
  <div class="modal-backdrop" role="presentation"><div class="modal" role="dialog" aria-modal="true" aria-label={exporting.kind==='word'?'Exporting Word document':'Exporting PDF'}><h3>{exporting.kind==='word'?'Exporting Word document':'Exporting PDF'}</h3><p role="status" aria-live="polite">{exporting.text}</p><div class="progress" aria-hidden="true"><span></span></div><p class="muted">The manuscript is not changed. You can cancel; no partial file is left behind.</p><div class="toolbar"><button disabled={exporting.stage==="cancel"} onclick={cancelExport}>Cancel export</button></div></div></div>
{/if}
{#if aLib}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="modal-backdrop" role="presentation" onkeydown={(e)=>{if(e.key==='Escape')aLib=null;}}>
    <div class="modal library" role="dialog" aria-modal="true" aria-label="Artwork Library">
      <ArtworkLibrary items={artPrefs.scope==='shared'?sharedItems:artItems} scope={artPrefs.scope} hasShared={!!appSettings.sharedArtworkDir} prefs={artPrefs} usage={artUsage} missing={[]} mode={aLib.mode==='replace'?'replace':aLib.mode==='insert'?'insert':'browse'} thumb={artThumb} note={aLibNote||artNote} canImport={artPrefs.scope==='shared'||!!root||true}
        onscope={(sc)=>setArtPrefs({scope:sc})} onprefs={setArtPrefs} onpick={(i)=>void alPick(i)} onimport={(f)=>void alImport(f)} ondelete={askDelete} onreplace={(i)=>{aLib=null;replaceFrom=i;}} oncategory={(i,c)=>void setCategory(i,c)} onclose={()=>aLib=null}/>
    </div>
  </div>
{/if}
{#if replaceFrom}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="modal-backdrop" role="presentation" onkeydown={(e)=>{if(e.key==='Escape')replaceFrom=null;}}>
    <div class="modal library" role="dialog" aria-modal="true" aria-label="Choose replacement artwork">
      <h2>Replace {replaceFrom.name}</h2>
      <ArtworkLibrary items={artItems.filter(i=>i.path!==replaceFrom!.path)} scope="book" hasShared={false} prefs={artPrefs} usage={artUsage} missing={[]} mode="replace" thumb={artThumb} note="" canImport={false}
        onscope={()=>{}} onprefs={setArtPrefs} onpick={(to)=>{const f=replaceFrom!;replaceFrom=null;applyReplace(f,to);}} onimport={()=>{}} ondelete={()=>{}} onreplace={()=>{}} oncategory={()=>{}} onclose={()=>replaceFrom=null}/>
    </div>
  </div>
{/if}
{#if artConfirm}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="modal-backdrop" role="presentation" onkeydown={(e)=>{if(e.key==='Escape')artConfirm=null;}}>
    <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="ac-title"><h2 id="ac-title">{artConfirm.title}</h2>
      {#each artConfirm.lines as l}<p>{l}</p>{/each}
      <div class="toolbar"><button onclick={()=>artConfirm=null}>Cancel</button><button class="danger" onclick={async()=>{const c=artConfirm!;artConfirm=null;await c.run();}}>{artConfirm.confirm}</button></div></div>
  </div>
{/if}
{#if dialog}
  <div class="modal-backdrop" role="presentation" onkeydown={(e)=>{if(e.key==='Escape')dialog=null;}}>
    <form class="modal" role="dialog" aria-modal="true" aria-label={dialog.mode==='rename'?'Rename':'Add'} onsubmit={(e)=>{e.preventDefault();void submitDialog();}}>
      <h3>{dialog.mode==='rename'?'Rename display title':dialog.mode==='chapter'?'Add chapter':'Add section'}</h3>
      {#if dialog.mode==='section'}<label>Section type<select bind:value={dialog.kind}><option value="front-matter">Front matter</option><option value="appendix">Appendix</option><option value="back-matter">Back matter</option></select></label>{/if}
      <label>Title<input maxlength="160" bind:value={dialog.title}></label>
      {#if dialog.mode==='rename'}<label class="check"><input type="checkbox" bind:checked={dialog.renameFile}> Also rename the Markdown file ({book.sections[dialog.index].path.split('/').at(-1)}) to match</label>{/if}
      <p class="muted">Unsaved changes are saved first. {dialog.mode==='rename'?(dialog.renameFile?'The file is renamed safely: no existing file is overwritten and links in other chapters are updated.':'Only the displayed title changes, not the file name.'):''}</p>
      <div class="toolbar"><button type="button" onclick={()=>dialog=null}>Cancel</button><button class="primary" type="submit" disabled={!dialog.title.trim()}>{dialog.mode==='rename'?'Rename':'Add'}</button></div>
    </form>
  </div>
{/if}
{#if closeAsk}
  <div class="modal-backdrop" role="presentation">
    <div class="modal" role="dialog" aria-modal="true" aria-label="Unsaved changes">
      <h3>Unsaved changes</h3>
      <p>{dirtyDocs.length} document{dirtyDocs.length===1?' has':'s have'} unsaved changes: {dirtyDocs.map(docName).join(', ')}.</p>
      <div class="toolbar"><button onclick={()=>closeAsk=false}>Cancel</button><button class="danger" onclick={closeDiscard}>Discard and close</button><button class="primary" onclick={closeSaved}>Save all and close</button></div>
    </div>
  </div>
{/if}
