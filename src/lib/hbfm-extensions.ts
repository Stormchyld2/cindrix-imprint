/*
 * Block and span syntax adapted from marked-hbfm 1.0.3 (the Homebrewery Flavored Markdown parser), MIT licence,
 * Copyright (c) 2016 Scott Tolksdorf and the Homebrewery contributors: https://github.com/naturalcrit/homebrewery
 * Adapted for Imprint: TypeScript, no lodash, only the generic parts ({{...}} blocks and spans, `:::` blank lines).
 * The attribute grammar is kept so existing Homebrewery text keeps its meaning:
 *   {{class,#id,key:value,attr="x" text}}  (span)    and    {{class ... \n content \n}}  (block, may nest)
 */
import type { TokenizerAndRendererExtension, Tokens } from 'marked';

interface StyleTags { id: string | null; classes: string | null; styles: Record<string, string> | null; attributes: Record<string, string> | null; }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const SAFE_STYLE = /^[\w\-+*/()#%.,\s]*$/;

export function processStyleTags(input: string): StyleTags {
  let tags: string[] = input.match(/(?:[^, ":=]+|[:=](?:"[^"]*"|))+/g) ?? [];
  const take = (pred: (t: string) => boolean) => { const hit = tags.filter(pred); tags = tags.filter((t) => !pred(t)); return hit; };
  const id = take((t) => t.startsWith('#')).map((t) => t.slice(1))[0] ?? null;
  const classes = take((t) => !t.includes(':') && !t.includes('=')).join(' ') || null;
  const attributes: Record<string, string> = {};
  for (const tag of take((t) => t.includes('='))) {
    const i = tag.indexOf('=');
    const key = tag.slice(0, i).trim(), value = tag.slice(i + 1).replace(/"/g, '').trim();
    if (!['class', 'style', 'id'].includes(key) && /^[a-zA-Z][\w-]*$/.test(key) && !key.toLowerCase().startsWith('on')) attributes[key] = value;
  }
  const styles: Record<string, string> = {};
  for (const style of tags) {
    const i = style.indexOf(':');
    const key = style.slice(0, i).trim(), value = style.slice(i + 1).replace(/"?([^"]*)"?/g, '$1').trim();
    if (key && /^[a-zA-Z-]+$/.test(key) && SAFE_STYLE.test(value) && !/url\s*\(/i.test(value)) styles[key] = value; // no url(): nothing is fetched
  }
  return { id, classes, styles: Object.keys(styles).length ? styles : null, attributes: Object.keys(attributes).length ? attributes : null };
}
function attrs(tags: StyleTags, extraClass: string): string {
  const cls = [extraClass, tags.classes].filter(Boolean).join(' ');
  return (cls ? ` class="${esc(cls)}"` : '') + (tags.id ? ` id="${esc(tags.id)}"` : '')
    + (tags.styles ? ` style="${Object.entries(tags.styles).map(([k, v]) => `${k}:${esc(v)};`).join(' ')}"` : '')
    + (tags.attributes ? ' ' + Object.entries(tags.attributes).map(([k, v]) => `${k}="${esc(v)}"`).join(' ') : '');
}
type Ext = TokenizerAndRendererExtension & { [k: string]: unknown };

export const mustacheSpans: Ext = {
  name: 'mustacheSpans', level: 'inline',
  start(src) { return src.match(/{{[^{]/)?.index; },
  tokenizer(src) {
    const complete = /^{{[^\n]*}}/.exec(src); if (!complete) return;
    const delimiters = /{{(?=((?:[:=](?:"['\w,\-+*/()#%=?.&:!@$^;:[\]_= ]*"|[\w\-+*/()#%.]*)|[^"=':{}\s]*)*))\1 *|}}/g;
    let depth = 0, tags: StyleTags | null = null, openLength = 0, end = 0, d: RegExpExecArray | null;
    while ((d = delimiters.exec(complete[0]))) {
      if (!tags) { tags = processStyleTags(d[0].substring(2)); openLength = d[0].length; }
      if (d[0].startsWith('{{')) depth++;
      else if (d[0] === '}}' && depth !== 0 && --depth === 0) { end = delimiters.lastIndex; break; }
    }
    if (!end || !tags) return;
    const raw = src.slice(0, end), text = raw.slice(openLength || -2, -2);
    return { type: 'mustacheSpans', raw, text, tags, tokens: this.lexer.inlineTokens(text) } as Tokens.Generic;
  },
  renderer(token) { return `<span${attrs(token.tags as StyleTags, 'inline-block')}>${this.parser.parseInline(token.tokens!)}</span>`; },
};
export const mustacheDivs: Ext = {
  name: 'mustacheDivs', level: 'block',
  start(src) { return src.match(/\n *{{[^{]/m)?.index; },
  tokenizer(src) {
    const complete = /^ *{{[^\n}]* *\n.*\n *}}/s.exec(src); if (!complete) return;
    const delimiters = /^ *{{(?=((?:[:=](?:"['\w,\-+*/()#%=?.&:!@$^;:[\]_= ]*"|[\w\-()#%.]*)|[^"=':{}\s]*)*))\1 *$|^ *}}$/gm;
    let depth = 0, tags: StyleTags | null = null, openEnd = 0, end = 0, d: RegExpExecArray | null;
    while ((d = delimiters.exec(complete[0]))) {
      const delim = d[0].trim();
      if (!tags) { tags = processStyleTags(delim.substring(2)); openEnd = d.index + d[0].length; }
      if (delim.startsWith('{{')) depth++;
      else if (delim === '}}' && depth !== 0 && --depth === 0) { end = delimiters.lastIndex; break; }
    }
    if (!end || !tags) return;
    const raw = src.slice(0, end), text = raw.slice(openEnd, -2);
    return { type: 'mustacheDivs', raw, text, tags, tokens: this.lexer.blockTokens(text) } as Tokens.Generic;
  },
  renderer(token) { return `<div${attrs(token.tags as StyleTags, 'block')}>${this.parser.parse(token.tokens!)}</div>`; },
};
/** A line of colons adds that many blank lines (kept from Homebrewery). */
export const hardBreaks: Ext = {
  name: 'hardBreaks', level: 'block',
  start(src) { return src.match(/\n:+$/m)?.index; },
  tokenizer(src) {
    const m = /^(:+)(?:\n|$)/y.exec(src);
    if (m) return { type: 'hardBreaks', raw: m[0], length: m[1].length, text: '' } as Tokens.Generic;
  },
  renderer(token) { return `<div class="blank"></div>\n`.repeat(token.length as number); },
};
export const hbfmExtensions = [mustacheSpans, mustacheDivs, hardBreaks];
