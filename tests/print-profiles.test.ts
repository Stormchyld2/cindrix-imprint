import { describe, expect, test } from 'vitest';
import { BUILT_IN_PROFILES, evaluate, profileById, readiness, requiredGutter, effectiveProfile, parsePrintSettings, DEFAULT_PRINT, type Situation } from '../src/lib/print-profiles';

const base: Situation = { pages: 120, trimW: 6, trimH: 9, inside: 0.5, outside: 0.5, top: 0.5, bottom: 0.5, bleed: null, artwork: [], fonts: [], blankPages: [] };
const kdp = profileById('kdp-paperback');
const lvl = (f: ReturnType<typeof evaluate>, id: string) => f.find((x) => x.id === id)?.level;

describe('printer profiles', () => {
  test('every named preset states its source and verification date; generic ones state none', () => {
    for (const id of ['kdp-paperback', 'kdp-hardcover', 'lightning-source', 'ingramspark', 'lulu', 'mixam']) {
      const p = profileById(id); expect(p.sources.length, id).toBeGreaterThan(0);
      for (const s of p.sources) { expect(s.url).toMatch(/^https:\/\//); expect(s.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/); }
    }
    for (const id of ['digital', 'general-print', 'pod-x1a', 'commercial-x4', 'custom']) expect(profileById(id).sources).toEqual([]);
  });
  test('generic profiles do not assume a bleed, ink limit or ICC choice', () => {
    for (const id of ['pod-x1a', 'commercial-x4', 'general-print', 'custom']) { const p = profileById(id); expect(p.bleed).toBeNull(); expect(p.maxInk).toBeNull(); }
  });
  test('KDP gutter grows with page count', () => {
    expect(requiredGutter(kdp, 100)).toBe(0.375); expect(requiredGutter(kdp, 200)).toBe(0.5); expect(requiredGutter(kdp, 400)).toBe(0.625); expect(requiredGutter(kdp, 600)).toBe(0.75); expect(requiredGutter(kdp, 800)).toBe(0.875);
  });
  test('increasing the page count changes the minimum gutter and makes a valid margin fail', () => {
    const s = { ...base, inside: 0.5 };
    expect(lvl(evaluate(kdp, { ...s, pages: 280 }), 'gutter')).toBe('ok');
    expect(lvl(evaluate(kdp, { ...s, pages: 320 }), 'gutter')).toBe('error');
  });
  test('resizing artwork below the required resolution is an error naming the picture; correcting it clears it', () => {
    const p = effectiveProfile(profileById('lightning-source'), DEFAULT_PRINT); const art = { path: 'artwork/a.png', widthPx: 600, heightPx: 600, placedWIn: 2, placedHIn: 2 };
    expect(lvl(evaluate(p, { ...base, bleed: 0.125, artwork: [art] }), 'art-ppi')).toBeUndefined();
    const big = { ...art, placedWIn: 12, placedHIn: 12 };
    const f = evaluate(p, { ...base, bleed: 0.125, artwork: [big] }); const bad = f.find((x) => x.id === 'art-ppi'); expect(bad?.level).toBe('error'); expect(bad?.where).toBe('artwork/a.png');
    expect(readiness(f).ready).toBe(false);
    expect(readiness(evaluate(p, { ...base, bleed: 0.125, artwork: [art] })).errors).toBe(0);
  });
  test('missing artwork is a blocking error', () => { expect(lvl(evaluate(kdp, { ...base, artwork: [{ path: 'artwork/x.png', widthPx: 0, heightPx: 0, placedWIn: 1, placedHIn: 1, missing: true }] }), 'art-missing')).toBe('error'); });
  test('changing trim size to an unsupported one is flagged', () => {
    expect(lvl(evaluate(kdp, base), 'trim')).toBe('ok'); expect(lvl(evaluate(kdp, { ...base, trimW: 5.9, trimH: 8.9 }), 'trim')).toBe('error');
  });
  test('bleed that does not match the profile warns; outside margins need more room with bleed', () => {
    expect(lvl(evaluate(kdp, { ...base, bleed: 0.2 }), 'bleed')).toBe('warn');
    expect(lvl(evaluate(kdp, { ...base, outside: 0.3, top: 0.3, bottom: 0.3 }), 'margins')).toBe('ok');
    expect(lvl(evaluate(kdp, { ...base, bleed: 0.125, outside: 0.3, top: 0.3, bottom: 0.3 }), 'margins')).toBe('error');
  });
  test('content outside the safe area is a warning, not silently changed', () => {
    const p = profileById('lightning-source'); expect(lvl(evaluate(p, { ...base, bleed: 0.125, outside: 0.4 }), 'safe')).toBe('warn');
  });
  test('odd page count blocks only profiles that need an even count', () => {
    expect(lvl(evaluate(profileById('ingramspark'), { ...base, pages: 121 }), 'even')).toBe('warn'); expect(evaluate(kdp, { ...base, pages: 121 }).find((f) => f.id === 'even')).toBeUndefined();
  });
  test('colour, ink, PDF/X and transparency requirements are marked as needing external conversion or verification, never passed', () => {
    const f = evaluate(profileById('lightning-source'), base);
    for (const id of ['pdfx', 'ink', 'color', 'transparency', 'icc']) expect(lvl(f, id)).toBe('unverifiable');
    expect(f.find((x) => x.id === 'pdfx')!.message).toMatch(/external conversion or verification/);
    expect(lvl(f, 'embed')).toBe('pending');
    expect(lvl(evaluate(profileById('ingramspark'), base), 'black')).toBe('unverifiable');
    expect(lvl(evaluate(kdp, { ...base, pages: null }), 'pages')).toBe('unverifiable');
  });
  test('missing fonts are reported; digital distribution has no printer rules', () => {
    expect(lvl(evaluate(kdp, { ...base, fonts: [{ name: 'Nope', installed: false }] }), 'fonts')).toBe('error');
    expect(evaluate(profileById('digital'), base).map((f) => f.level)).toEqual(['ok']);
  });
  test('publication overrides leave the preset untouched', () => {
    const p = profileById('lightning-source'); const o = effectiveProfile(p, { ...DEFAULT_PRINT, minPpi: 150, maxInk: 280 });
    expect(o.minPpi).toBe(150); expect(o.maxInk).toBe(280); expect(p.minPpi).toBe(72); expect(p.maxInk).toBe(240); expect(BUILT_IN_PROFILES.length).toBeGreaterThanOrEqual(11);
  });
  test('stored settings are validated', () => {
    expect(parsePrintSettings({ profileId: 'kdp-paperback', trimW: 6, bleed: 5, junk: 1 })).toMatchObject({ profileId: 'kdp-paperback', trimW: 6, bleed: null });
    expect(parsePrintSettings(null).profileId).toBe('digital');
  });
});
