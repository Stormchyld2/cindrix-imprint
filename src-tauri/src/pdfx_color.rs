//! Colour stage of the print-PDF finisher: converts DeviceRGB content to the output
//! profile's colour space (CMYK).
//!
//! Written from the PDF operator and colour-space definitions and the Little CMS API
//! documentation; no GPL/AGPL source consulted. Approximations are listed in
//! `ColorReport::notes`; anything not converted is counted, never hidden.

use lcms2::{Flags, Intent, PixelFormat, Profile, Transform};
use lopdf::{Dictionary, Document, Object, ObjectId, Stream};
use std::collections::HashSet;

#[derive(Default, Debug)]
pub struct ColorReport {
    pub operators_converted: usize,
    pub images_converted: usize,
    pub images_not_converted: usize,
    pub shadings_converted: usize,
    pub shadings_not_converted: usize,
    pub streams_with_unknown_colour_spaces: usize,
    pub notes: Vec<String>,
}

pub struct Converter {
    tf: Transform<[u16; 3], [u16; 4]>,
    dest_icc: Vec<u8>,
    /// Maximum total ink (sum of C, M, Y, K) as a fraction, for example 2.4.
    max_ink: f64,
}

fn num(o: &Object) -> Option<f64> {
    match o { Object::Integer(i) => Some(*i as f64), Object::Real(r) => Some(*r), _ => None }
}

impl Converter {
    pub fn new(cmyk_profile: &[u8], max_ink_percent: f64) -> Result<Self, String> {
        if !(100.0..=400.0).contains(&max_ink_percent) { return Err("The ink limit must be between 100% and 400%.".into()); }
        let dest = Profile::new_icc(cmyk_profile).map_err(|e| format!("The output profile could not be read: {e}"))?;
        if dest.color_space() != lcms2::ColorSpaceSignature::CmykData {
            return Err("The output profile is not a CMYK profile.".into());
        }
        let src = Profile::new_srgb();
        let tf = Transform::new_flags(&src, PixelFormat::RGB_16, &dest, PixelFormat::CMYK_16,
            Intent::Perceptual, Flags::BLACKPOINT_COMPENSATION)
            .map_err(|e| format!("The colour transform could not be built: {e}"))?;
        Ok(Self { tf, dest_icc: cmyk_profile.to_vec(), max_ink: max_ink_percent / 100.0 })
    }

    /// sRGB (0..1) to CMYK (0..1). Neutral greys become K only, so black text and rules print from
    /// the black plate alone; other colours go through the profile and are limited to the ink limit.
    pub fn rgb_to_cmyk(&self, r: f64, g: f64, b: f64) -> [f64; 4] {
        let (r, g, b) = (r.clamp(0.0, 1.0), g.clamp(0.0, 1.0), b.clamp(0.0, 1.0));
        if (r - g).abs() < 1e-4 && (g - b).abs() < 1e-4 { return [0.0, 0.0, 0.0, 1.0 - r]; }
        let to16 = |v: f64| (v * 65535.0).round() as u16;
        let mut out = [[0u16; 4]];
        self.tf.transform_pixels(&[[to16(r), to16(g), to16(b)]], &mut out);
        let mut c = [out[0][0] as f64 / 65535.0, out[0][1] as f64 / 65535.0, out[0][2] as f64 / 65535.0, out[0][3] as f64 / 65535.0];
        let sum: f64 = c.iter().sum();
        if sum > self.max_ink {
            let cmy: f64 = c[0] + c[1] + c[2];
            let room = (self.max_ink - c[3]).max(0.0);
            if cmy > 0.0 { let k = (room / cmy).min(1.0); for v in c.iter_mut().take(3) { *v *= k; } }
        }
        c
    }

    fn pixels(&self, tf: &Transform<[u16; 3], [u16; 4]>, rgb: &[u8]) -> Vec<u8> {
        let src: Vec<[u16; 3]> = rgb.chunks_exact(3).map(|p| [p[0] as u16 * 257, p[1] as u16 * 257, p[2] as u16 * 257]).collect();
        let mut out = vec![[0u16; 4]; src.len()];
        tf.transform_pixels(&src, &mut out);
        let mut bytes = Vec::with_capacity(src.len() * 4);
        for (p, q) in src.iter().zip(out.iter()) {
            let mut c = [q[0] as f64 / 65535.0, q[1] as f64 / 65535.0, q[2] as f64 / 65535.0, q[3] as f64 / 65535.0];
            if p[0] == p[1] && p[1] == p[2] { c = [0.0, 0.0, 0.0, 1.0 - p[0] as f64 / 65535.0]; }
            let sum: f64 = c.iter().sum();
            if sum > self.max_ink {
                let cmy: f64 = c[0] + c[1] + c[2];
                let room = (self.max_ink - c[3]).max(0.0);
                if cmy > 0.0 { let k = (room / cmy).min(1.0); for v in c.iter_mut().take(3) { *v *= k; } }
            }
            for v in c { bytes.push((v * 255.0).round() as u8); }
        }
        bytes
    }
}

// ---- content stream scanner -------------------------------------------------------------

#[derive(Clone, Copy, PartialEq)]
enum Cs { Gray, Rgb, Other }

fn is_ws(b: u8) -> bool { matches!(b, 0 | 9 | 10 | 12 | 13 | 32) }
fn is_delim(b: u8) -> bool { matches!(b, b'(' | b')' | b'<' | b'>' | b'[' | b']' | b'{' | b'}' | b'/' | b'%') }

/// Split a content stream into tokens (operands and operators) as byte ranges.
fn tokens(d: &[u8]) -> Vec<(usize, usize)> {
    let mut t = vec![]; let mut i = 0;
    while i < d.len() {
        let b = d[i];
        if is_ws(b) { i += 1; continue; }
        let s = i;
        match b {
            b'%' => { while i < d.len() && d[i] != 10 && d[i] != 13 { i += 1; } continue; }
            b'(' => { let mut depth = 0; while i < d.len() { match d[i] { b'\\' => i += 1, b'(' => depth += 1, b')' => { depth -= 1; if depth == 0 { i += 1; break; } } _ => {} } i += 1; } }
            b'<' if d.get(i + 1) == Some(&b'<') => { i += 2; }
            b'>' if d.get(i + 1) == Some(&b'>') => { i += 2; }
            b'<' => { while i < d.len() && d[i] != b'>' { i += 1; } i += 1; }
            b'[' | b']' | b'{' | b'}' | b')' | b'>' => { i += 1; }
            b'/' => { i += 1; while i < d.len() && !is_ws(d[i]) && !is_delim(d[i]) { i += 1; } }
            _ => { while i < d.len() && !is_ws(d[i]) && !is_delim(d[i]) { i += 1; } }
        }
        t.push((s, i.min(d.len())));
    }
    t
}

fn parse_f(b: &[u8]) -> Option<f64> { std::str::from_utf8(b).ok()?.parse::<f64>().ok() }
fn f4(c: [f64; 4]) -> String { c.iter().map(|v| { let s = format!("{:.4}", v); s.trim_end_matches('0').trim_end_matches('.').to_string() }).map(|s| if s.is_empty() { "0".into() } else { s }).collect::<Vec<_>>().join(" ") }

impl Converter {
    pub fn convert_content(&self, d: &[u8], rep: &mut ColorReport) -> Vec<u8> {
        let tk = tokens(d);
        let mut out: Vec<u8> = Vec::with_capacity(d.len() + d.len() / 8);
        let mut operands: Vec<(usize, usize)> = vec![];
        let (mut fill, mut stroke) = (Cs::Gray, Cs::Gray);
        let mut stack: Vec<(Cs, Cs)> = vec![];
        let mut unknown = false;
        let emit = |out: &mut Vec<u8>, ops: &[(usize, usize)], op: &[u8]| {
            for (s, e) in ops { out.extend_from_slice(&d[*s..*e]); out.push(b' '); }
            out.extend_from_slice(op); out.push(b'\n');
        };
        for (s, e) in tk {
            let tok = &d[s..e];
            let first = tok[0];
            let is_operand = first == b'/' || first == b'(' || first == b'<' || first == b'[' || first == b']' || first == b'>' || first == b'-' || first == b'+' || first == b'.' || first.is_ascii_digit() || tok == b"true" || tok == b"false" || tok == b"null";
            if is_operand { operands.push((s, e)); continue; }
            let nums: Vec<f64> = operands.iter().filter_map(|(a, b)| parse_f(&d[*a..*b])).collect();
            let all_nums = nums.len() == operands.len();
            match tok {
                b"rg" | b"RG" if all_nums && nums.len() == 3 => {
                    out.extend_from_slice(format!("{} {}\n", f4(self.rgb_to_cmyk(nums[0], nums[1], nums[2])), if tok == b"rg" { "k" } else { "K" }).as_bytes());
                    rep.operators_converted += 1;
                    if tok == b"rg" { fill = Cs::Other } else { stroke = Cs::Other }
                }
                b"g" | b"G" => { if tok == b"g" { fill = Cs::Gray } else { stroke = Cs::Gray } emit(&mut out, &operands, tok); }
                b"k" | b"K" => { if tok == b"k" { fill = Cs::Other } else { stroke = Cs::Other } emit(&mut out, &operands, tok); }
                b"cs" | b"CS" => {
                    let name = operands.last().map(|(a, b)| &d[*a..*b]).unwrap_or(b"");
                    let st = match name { b"/DeviceRGB" => Cs::Rgb, b"/DeviceGray" => Cs::Gray, b"/DeviceCMYK" | b"/Pattern" => Cs::Other, _ => { unknown = true; Cs::Other } };
                    if st == Cs::Rgb { out.extend_from_slice(b"/DeviceCMYK "); out.extend_from_slice(tok); out.push(b'\n'); } else { emit(&mut out, &operands, tok); }
                    if tok == b"cs" { fill = st } else { stroke = st }
                }
                b"sc" | b"scn" | b"SC" | b"SCN" => {
                    let upper = tok[0] == b'S';
                    let cur = if upper { stroke } else { fill };
                    if cur == Cs::Rgb && all_nums && nums.len() == 3 {
                        out.extend_from_slice(format!("{} {}\n", f4(self.rgb_to_cmyk(nums[0], nums[1], nums[2])), if upper { "K" } else { "k" }).as_bytes());
                        rep.operators_converted += 1;
                    } else { emit(&mut out, &operands, tok); }
                }
                b"q" => { stack.push((fill, stroke)); emit(&mut out, &operands, tok); }
                b"Q" => { if let Some((f, s)) = stack.pop() { fill = f; stroke = s; } emit(&mut out, &operands, tok); }
                b"BI" => { unknown = true; rep.notes.push("An inline image was left unchanged (not supported).".into()); emit(&mut out, &operands, tok); }
                _ => emit(&mut out, &operands, tok),
            }
            operands.clear();
        }
        if unknown { rep.streams_with_unknown_colour_spaces += 1; }
        out
    }
}

// ---- document-level conversion -------------------------------------------------------------

fn is_name(o: Option<&Object>, n: &[u8]) -> bool { matches!(o, Some(Object::Name(x)) if x == n) }

fn arr3(d: &Dictionary, k: &[u8], default: [f64; 3]) -> Option<[f64; 3]> {
    match d.get(k) {
        Ok(Object::Array(a)) if a.len() == 3 => Some([num(&a[0])?, num(&a[1])?, num(&a[2])?]),
        Err(_) => Some(default),
        _ => None,
    }
}

fn real_array(v: [f64; 4]) -> Object { Object::Array(v.iter().map(|x| Object::Real(*x)).collect()) }

impl Converter {
    /// Convert an RGB function in place. Exponential functions have their end colours converted
    /// (the mid-tones are then interpolated in CMYK, an approximation); stitching functions recurse.
    fn function(&self, f: &mut Dictionary, refs: &mut Vec<ObjectId>) -> bool {
        match f.get(b"FunctionType").ok().and_then(|x| x.as_i64().ok()) {
            Some(2) => {
                let (Some(c0), Some(c1)) = (arr3(f, b"C0", [0.0; 3]), arr3(f, b"C1", [1.0; 3])) else { return false };
                f.set("C0", real_array(self.rgb_to_cmyk(c0[0], c0[1], c0[2])));
                f.set("C1", real_array(self.rgb_to_cmyk(c1[0], c1[1], c1[2])));
                true
            }
            Some(3) => {
                let mut ok = true;
                if let Ok(Object::Array(a)) = f.get_mut(b"Functions") {
                    for x in a.iter_mut() {
                        match x { Object::Reference(id) => refs.push(*id), Object::Dictionary(d) => ok &= self.function(d, refs), _ => ok = false }
                    }
                } else { ok = false; }
                ok
            }
            _ => false,
        }
    }

    fn shading_dict(&self, d: &mut Dictionary, refs: &mut Vec<ObjectId>, rep: &mut ColorReport) {
        if !d.has(b"ShadingType") { return; }
        if !is_name(d.get(b"ColorSpace").ok(), b"DeviceRGB") { return; }
        let ty = d.get(b"ShadingType").ok().and_then(|x| x.as_i64().ok()).unwrap_or(0);
        let mut ok = matches!(ty, 2 | 3);
        if ok {
            match d.get_mut(b"Function") {
                Ok(Object::Reference(id)) => refs.push(*id),
                Ok(Object::Dictionary(f)) => ok = self.function(f, refs),
                _ => ok = false,
            }
        }
        if ok {
            d.set("ColorSpace", "DeviceCMYK");
            rep.shadings_converted += 1;
        } else {
            rep.shadings_not_converted += 1;
        }
    }

    fn walk(&self, o: &mut Object, refs: &mut Vec<ObjectId>, rep: &mut ColorReport) {
        match o {
            Object::Dictionary(d) => {
                self.shading_dict(d, refs, rep);
                if d.has(b"Group") { if let Ok(Object::Dictionary(g)) = d.get_mut(b"Group") { if is_name(g.get(b"CS").ok(), b"DeviceRGB") { g.set("CS", "DeviceCMYK"); } } }
                for (_, v) in d.iter_mut() { self.walk(v, refs, rep); }
            }
            Object::Stream(s) => {
                self.shading_dict(&mut s.dict, refs, rep);
                if let Ok(Object::Dictionary(g)) = s.dict.get_mut(b"Group") { if is_name(g.get(b"CS").ok(), b"DeviceRGB") { g.set("CS", "DeviceCMYK"); } }
                for (_, v) in s.dict.iter_mut() { self.walk(v, refs, rep); }
            }
            Object::Array(a) => { for v in a.iter_mut() { self.walk(v, refs, rep); } }
            _ => {}
        }
    }

    /// `source` is the embedded ICC profile of an ICCBased RGB image; `None` means DeviceRGB (read as sRGB).
    fn image(&self, s: &mut Stream, source: Option<&[u8]>, rep: &mut ColorReport) {
        let w = s.dict.get(b"Width").ok().and_then(|x| x.as_i64().ok()).unwrap_or(0) as usize;
        let h = s.dict.get(b"Height").ok().and_then(|x| x.as_i64().ok()).unwrap_or(0) as usize;
        let bpc = s.dict.get(b"BitsPerComponent").ok().and_then(|x| x.as_i64().ok()).unwrap_or(0);
        let plain = !s.dict.has(b"Filter") || is_name(s.dict.get(b"Filter").ok(), b"FlateDecode");
        if bpc != 8 || !plain || s.dict.has(b"Decode") || s.dict.has(b"ImageMask") {
            rep.images_not_converted += 1;
            return;
        }
        let tf = match source {
            None => None,
            Some(bytes) => match (Profile::new_icc(bytes), Profile::new_icc(&self.dest_icc)) {
                (Ok(src), Ok(dst)) => Transform::new_flags(&src, PixelFormat::RGB_16, &dst, PixelFormat::CMYK_16, Intent::Perceptual, Flags::BLACKPOINT_COMPENSATION).ok(),
                _ => { rep.images_not_converted += 1; return; }
            },
        };
        let tf_ref = tf.as_ref().unwrap_or(&self.tf);
        match s.decompressed_content() {
            Ok(raw) if raw.len() == w * h * 3 => {
                let cmyk = self.pixels(tf_ref, &raw);
                s.dict.remove(b"Filter"); s.dict.remove(b"DecodeParms");
                s.dict.set("ColorSpace", "DeviceCMYK");
                s.set_plain_content(cmyk);
                let _ = s.compress();
                rep.images_converted += 1;
            }
            _ => rep.images_not_converted += 1,
        }
    }

    /// Convert page, form and pattern content, shadings, groups and RGB images in the document.
    pub fn convert_document(&self, doc: &mut Document, rep: &mut ColorReport) {
        // Page contents: merge into one converted stream per page.
        let pages: Vec<ObjectId> = doc.get_pages().values().copied().collect();
        for pid in pages {
            let content = doc.get_page_content(pid);
            let new = self.convert_content(&content, rep);
            let sid = doc.add_object(Stream::new(Dictionary::new(), new));
            if let Ok(Object::Dictionary(d)) = doc.get_object_mut(pid) { d.set("Contents", sid); }
        }
        // Forms, tiling patterns and images.
        let ids: Vec<ObjectId> = doc.objects.keys().copied().collect();
        let mut done: HashSet<ObjectId> = HashSet::new();
        for id in &ids {
            let kind = match doc.objects.get(id) {
                Some(Object::Stream(s)) => {
                    if is_name(s.dict.get(b"Subtype").ok(), b"Form") || s.dict.get(b"PatternType").ok().and_then(|x| x.as_i64().ok()) == Some(1) { 1 }
                    else if is_name(s.dict.get(b"Subtype").ok(), b"Image") { 2 } else { 0 }
                }
                _ => 0,
            };
            if kind == 1 {
                if let Some(Object::Stream(s)) = doc.objects.get_mut(id) {
                    if let Ok(raw) = s.decompressed_content() {
                        let new = self.convert_content(&raw, rep);
                        s.dict.remove(b"Filter"); s.dict.remove(b"DecodeParms");
                        s.set_plain_content(new); let _ = s.compress();
                    }
                }
            } else if kind == 2 {
                // Work out the source colour space first (needs read access to the document).
                let cs = match doc.objects.get(id) { Some(Object::Stream(s)) => s.dict.get(b"ColorSpace").ok().cloned(), _ => None };
                let mut source: Option<Vec<u8>> = None;
                let mut rgb = false;
                match &cs {
                    Some(Object::Name(n)) if n == b"DeviceRGB" => rgb = true,
                    Some(Object::Array(a)) if a.len() == 2 && is_name(a.first(), b"ICCBased") => {
                        if let Object::Reference(r) = &a[1] {
                            if let Some(Object::Stream(p)) = doc.objects.get(r) {
                                if p.dict.get(b"N").ok().and_then(|x| x.as_i64().ok()) == Some(3) {
                                    if let Ok(b) = p.decompressed_content() { source = Some(b); rgb = true; }
                                }
                            }
                        }
                    }
                    _ => {}
                }
                if rgb {
                    if let Some(Object::Stream(s)) = doc.objects.get_mut(id) { self.image(s, source.as_deref(), rep); }
                }
            }
        }
        // Shadings, their functions and transparency group colour spaces.
        let mut refs: Vec<ObjectId> = vec![];
        for id in &ids { if let Some(o) = doc.objects.get_mut(id) { self.walk(o, &mut refs, rep); } }
        while let Some(id) = refs.pop() {
            if !done.insert(id) { continue; }
            let mut more = vec![];
            match doc.objects.get_mut(&id) {
                Some(Object::Dictionary(f)) => { self.function(f, &mut more); }
                Some(Object::Stream(s)) => { self.function(&mut s.dict, &mut more); }
                _ => {}
            }
            refs.extend(more);
        }
        doc.prune_objects();
        rep.notes.push("Gradients are converted at their end colours and interpolated in CMYK (approximation).".into());
        rep.notes.push("Grey and neutral colours print from the black plate only.".into());
    }
}

/// Count DeviceRGB use left in a PDF: colour operators in content, and names in dictionaries.
pub fn residual_rgb(doc: &Document) -> usize {
    let mut n = 0;
    fn count(o: &Object, n: &mut usize) {
        match o {
            Object::Name(x) if x == b"DeviceRGB" => *n += 1,
            Object::Dictionary(d) => d.iter().for_each(|(_, v)| count(v, n)),
            Object::Stream(s) => s.dict.iter().for_each(|(_, v)| count(v, n)),
            Object::Array(a) => a.iter().for_each(|v| count(v, n)),
            _ => {}
        }
    }
    for o in doc.objects.values() {
        count(o, &mut n);
        if let Object::Stream(s) = o {
            if let Ok(raw) = s.decompressed_content() {
                let tk = tokens(&raw);
                for (a, b) in tk { if matches!(&raw[a..b], b"rg" | b"RG") { n += 1; } }
            }
        }
    }
    n
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A deliberately crude synthetic CMYK output profile (2x2x2 Lab grid), built in code so tests need
    /// no third-party profile file. Its colours are not accurate; tests check structure and limits only.
    fn cmyk_profile() -> Option<Vec<u8>> {
        fn s15(v: f64) -> [u8; 4] { ((v * 65536.0).round() as i32).to_be_bytes() }
        let mut lut: Vec<u8> = vec![];
        lut.extend_from_slice(b"mft1"); lut.extend_from_slice(&[0; 4]);
        lut.extend_from_slice(&[3, 4, 2, 0]);
        for v in [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0] { lut.extend_from_slice(&s15(v)); }
        for _ in 0..3 { lut.extend((0..=255u8).collect::<Vec<_>>()); }
        for l in [0u8, 1] { for a in [0u8, 1] { for b in [0u8, 1] {
            // dark corner: black only; light corners: coloured, some above any sensible ink limit
            let (c, m, y, k): (u8, u8, u8, u8) = if l == 0 { (200, 150, 150, 255) } else { (if a == 0 { 255 } else { 0 }, if a == 1 { 255 } else { 40 }, if b == 1 { 255 } else { 40 }, if a == 1 && b == 1 { 230 } else { 0 }) };
            lut.extend_from_slice(&[c, m, y, k]);
        } } }
        for _ in 0..4 { lut.extend((0..=255u8).collect::<Vec<_>>()); }
        let pad = |mut v: Vec<u8>| { while v.len() % 4 != 0 { v.push(0); } v };
        let lut = pad(lut);
        let mut desc = vec![]; desc.extend_from_slice(b"desc"); desc.extend_from_slice(&[0; 4]);
        desc.extend_from_slice(&5u32.to_be_bytes()); desc.extend_from_slice(b"Test\0");
        desc.extend_from_slice(&[0; 4 + 4 + 2 + 1 + 67]);
        let desc = pad(desc);
        let mut wt = vec![]; wt.extend_from_slice(b"XYZ "); wt.extend_from_slice(&[0; 4]);
        for v in [0.9642, 1.0, 0.8249] { wt.extend_from_slice(&s15(v)); }
        let mut cp = vec![]; cp.extend_from_slice(b"text"); cp.extend_from_slice(&[0; 4]); cp.extend_from_slice(b"none\0");
        let cp = pad(cp);
        let tags: Vec<(&[u8; 4], &Vec<u8>)> = vec![(b"desc", &desc), (b"wtpt", &wt), (b"cprt", &cp), (b"B2A0", &lut), (b"B2A1", &lut), (b"B2A2", &lut)];
        let table_len = 4 + tags.len() * 12;
        let mut body = vec![]; let mut table = vec![]; table.extend_from_slice(&(tags.len() as u32).to_be_bytes());
        let mut offsets: Vec<(usize, usize)> = vec![];
        for (sig, data) in &tags {
            let off = 128 + table_len + body.len();
            // identical data reuse is not needed; store each copy
            table.extend_from_slice(*sig); table.extend_from_slice(&(off as u32).to_be_bytes()); table.extend_from_slice(&(data.len() as u32).to_be_bytes());
            body.extend_from_slice(data); offsets.push((off, data.len()));
        }
        let total = 128 + table_len + body.len();
        let mut h = vec![0u8; 128];
        h[0..4].copy_from_slice(&(total as u32).to_be_bytes());
        h[8] = 2; h[9] = 0x40;
        h[12..16].copy_from_slice(b"prtr"); h[16..20].copy_from_slice(b"CMYK"); h[20..24].copy_from_slice(b"Lab ");
        h[36..40].copy_from_slice(b"acsp");
        for (i, v) in [0.9642f64, 1.0, 0.8249].iter().enumerate() { h[68 + i * 4..72 + i * 4].copy_from_slice(&s15(*v)); }
        let mut out = h; out.extend(table); out.extend(body);
        Some(out)
    }

    /// Regenerates the fixture used by the native Windows check: IMPRINT_WRITE_TEST_ICC=1 cargo test writes_the_fixture_profile
    #[test]
    fn writes_the_fixture_profile() {
        let bytes = cmyk_profile().unwrap();
        assert!(Converter::new(&bytes, 300.0).is_ok());
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/tests-data/synthetic-cmyk.icc");
        if std::env::var("IMPRINT_WRITE_TEST_ICC").is_ok() { std::fs::write(path, &bytes).unwrap(); }
        else if let Ok(on_disk) = std::fs::read(path) { assert_eq!(on_disk, bytes, "tests-data/synthetic-cmyk.icc is out of date"); }
    }

    #[test]
    fn content_operators_convert_and_black_stays_on_the_k_plate() {
        let Some(icc) = cmyk_profile() else { eprintln!("SKIPPED: no CMYK test profile"); return };
        let c = Converter::new(&icc, 300.0).unwrap();
        let mut rep = ColorReport::default();
        let out = c.convert_content(b"q 0 0 0 rg 1 0 0 RG (rg) Tj 0.5 g /DeviceRGB cs 0.2 0.4 0.6 sc 10 10 m Q", &mut rep);
        let t = String::from_utf8(out).unwrap();
        assert!(t.contains("0 0 0 1 k"), "{t}");
        assert!(t.contains("(rg) Tj"), "string operand must survive: {t}");
        assert!(t.contains("/DeviceCMYK cs") && !t.contains("0.2 0.4 0.6 sc"), "{t}");
        assert_eq!(rep.operators_converted, 3);
        let k = c.rgb_to_cmyk(1.0, 0.0, 0.0);
        assert!(k.iter().sum::<f64>() <= 3.0 + 1e-9 && k[0] + k[1] + k[2] > 0.0, "{k:?}");
    }

    #[test]
    fn ink_limit_is_enforced() {
        let Some(icc) = cmyk_profile() else { return };
        let c = Converter::new(&icc, 200.0).unwrap();
        for (r, g, b) in [(0.0, 0.0, 1.0), (0.1, 0.0, 0.2), (0.0, 0.5, 0.0), (1.0, 0.0, 0.0)] {
            let k = c.rgb_to_cmyk(r, g, b);
            assert!(k.iter().sum::<f64>() <= 2.0 + 1e-6, "{r} {g} {b}: {k:?}");
        }
    }

    #[test]
    fn rejects_non_cmyk_and_bad_limits() {
        assert!(Converter::new(&lcms2::Profile::new_srgb().icc().unwrap(), 300.0).is_err());
        if let Some(icc) = cmyk_profile() { assert!(Converter::new(&icc, 50.0).is_err()); }
    }

    #[test]
    fn real_chromium_export_converts_fully_and_finishes() {
        let Some(icc) = cmyk_profile() else { eprintln!("SKIPPED: no CMYK test profile"); return };
        let src = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests-data/skia-sample.pdf")).unwrap();
        let mut doc = Document::load_mem(&src).unwrap();
        let before = residual_rgb(&doc);
        assert!(before > 0, "the sample must contain RGB");
        let c = Converter::new(&icc, 300.0).unwrap();
        let mut rep = ColorReport::default();
        c.convert_document(&mut doc, &mut rep);
        let mut buf = vec![]; doc.save_to(&mut buf).unwrap();
        let again = Document::load_mem(&buf).unwrap();
        eprintln!("before {before}, after {}, report {:?}", residual_rgb(&again), rep);
        assert_eq!(rep.images_not_converted, 0, "{rep:?}");
        assert_eq!(rep.shadings_not_converted, 0, "{rep:?}");
        assert_eq!(rep.streams_with_unknown_colour_spaces, 0, "{rep:?}");
        assert!(rep.images_converted >= 1 && rep.shadings_converted >= 1 && rep.operators_converted >= 1, "{rep:?}");
        assert_eq!(residual_rgb(&again), 0, "RGB left over");
        // Optional: write the finished file for manual inspection with other tools.
        if let Ok(path) = std::env::var("IMPRINT_PDFX_OUT") {
            let o = crate::pdfx::FinishOptions {
                rendered_bleed: 0.0, bleed: crate::pdfx::Bleed { top: 0.0, bottom: 0.0, outside: 0.0, inside: 0.0 },
                title: "Sample", producer: "Cindrix Imprint", icc_profile: &icc, condition_identifier: "Synthetic test", condition_info: "Synthetic test profile",
                timestamp: "20261226120000", document_id: "00112233445566778899aabbccddeeff", first_page_recto: true,
            };
            let (out, _) = crate::pdfx::finish(&buf, &o).unwrap();
            std::fs::write(path, out).unwrap();
        }
    }
}
