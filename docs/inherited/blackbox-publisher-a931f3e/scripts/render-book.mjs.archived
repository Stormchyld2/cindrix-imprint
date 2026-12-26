import { defineConfig } from '@vivliostyle/cli';
import { readFileSync, writeFileSync, realpathSync, existsSync, cpSync, lstatSync } from 'node:fs';
import { resolve, relative, isAbsolute, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [rootArg, workArg, sectionArg] = process.argv.slice(2);
// Rust canonicalize emits extended-length Windows paths; browser and URL tooling
// expect ordinary drive/UNC paths.
function normalPath(p){
  if(process.platform!=='win32')return p;
  if(p.startsWith('\\\\?\\UNC\\'))return '\\\\'+p.slice(8);
  if(p.startsWith('\\\\?\\'))return p.slice(4);
  return p;
}
let root = realpathSync(normalPath(rootArg));
const work = realpathSync(normalPath(workArg));
function source(path) {
  if (typeof path !== 'string' || isAbsolute(path) || path.split(/[\\/]/).some(p=>!p || p==='..' || p==='.' || p.includes(':'))) throw Error('Invalid source path');
  const full = realpathSync(resolve(root,path));
  const rel = relative(root,full);
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error('Source outside book');
  return full;
}
const draftFile=join(work,'drafts.json');
if(existsSync(draftFile)){
  const snapshot=join(work,'snapshot');
  cpSync(root,snapshot,{recursive:true,filter:(src)=>{if(lstatSync(src).isSymbolicLink())throw Error('Symbolic links are not supported in draft snapshots');return !['exports','.git','node_modules'].includes(src.split(/[\\/]/).at(-1));}});
  root=realpathSync(snapshot);
  const original=JSON.parse(readFileSync(source('book.json'),'utf8'));
  const changes=JSON.parse(readFileSync(draftFile,'utf8'));
  if(changes.drafts.length!==original.sections.length)throw Error('Invalid draft count');
  original.sections.forEach((s,i)=>writeFileSync(source(s.path),changes.drafts[i]));
  writeFileSync(source(original.css),changes.stylesheet);
}
const book = JSON.parse(readFileSync(source('book.json'),'utf8'));
if (book.schemaVersion !== 1 || !Array.isArray(book.sections) || !book.sections.length) throw Error('Invalid book');
const sections = sectionArg === 'all' ? book.sections : [book.sections[Number(sectionArg)]];
if (sections.some(s=>!s)) throw Error('Invalid section');
const engineRoot=fileURLToPath(new URL('../',import.meta.url));
const browserManifest=join(engineRoot,'browser-path.txt');
let executableBrowser;
if(existsSync(browserManifest)){
  executableBrowser=realpathSync(resolve(engineRoot,readFileSync(browserManifest,'utf8').trim()));
  const rel=relative(engineRoot,executableBrowser);
  if(rel.startsWith('..')||isAbsolute(rel))throw Error('Bundled browser outside engine');
}
const config = defineConfig({
  ...(executableBrowser?{executableBrowser}:{}),
  title:book.title, language:'en', size:book.pageSize==='a4'?'A4':'letter',
  entry:sections.map(s=>source(s.path)), theme:source(book.css),
  workspaceDir:join(work,'workspace'), output:join(work,'publication.pdf'),
});
const configPath=join(work,'vivliostyle.config.mjs');
// JSON-only generated config; no book-provided executable configuration.
writeFileSync(configPath,'export default '+JSON.stringify(config)+';\n',{flag:'wx'});
const pkgPath=fileURLToPath(new URL('../node_modules/@vivliostyle/cli/package.json',import.meta.url));
const pkg=JSON.parse(readFileSync(pkgPath,'utf8'));
const bin=typeof pkg.bin==='string'?pkg.bin:pkg.bin.vivliostyle;
const cli=resolve(pkgPath,'..',bin);
const result=spawnSync(process.execPath,[cli,'build','--config',configPath],{cwd:root,stdio:'inherit',windowsHide:true});
if(result.error) throw result.error;
if(result.status!==0) process.exit(result.status||1);
