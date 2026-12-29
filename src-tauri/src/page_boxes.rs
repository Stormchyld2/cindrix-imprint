//! Page boxes for print PDFs: TrimBox, BleedBox, CropBox and MediaBox with per-edge bleed.
//!
//! This is ordinary PDF structure editing (no colour conversion, no output intent, no PDF/X claim).
//! The owner decided (2026-12-26) that Imprint has no native PDF/X engine: PDF/X conversion and
//! verification are done externally. Written from the PDF page-boundary definitions; no GPL source consulted.

use lopdf::{Document, Object, ObjectId};

/// Per-edge bleed in points. `inside` is the binding edge and normally 0.
#[derive(Clone, Copy, Debug)]
pub struct Bleed {
    pub top: f64,
    pub bottom: f64,
    pub outside: f64,
    pub inside: f64,
}

fn rect(v: [f64; 4]) -> Object {
    Object::Array(v.iter().map(|x| Object::Real(*x)).collect())
}

/// Set MediaBox, CropBox, BleedBox and TrimBox on every page. `u` is the uniform bleed the pages were rendered with.
pub fn set_boxes(doc: &mut Document, u: f64, bleed_in: Bleed, first_page_recto: bool) -> Result<Vec<(u32, ObjectId)>, String> {
    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    if pages.is_empty() { return Err("The PDF has no pages.".into()); }
    for (num, id) in &pages {
        let recto = (*num % 2 == 1) == first_page_recto;
        let dict = doc.get_object_mut(*id).and_then(|x| x.as_dict_mut()).map_err(|e| e.to_string())?;
        let m = dict.get(b"MediaBox").and_then(|x| x.as_array()).map_err(|_| "A page has no MediaBox.".to_string())?;
        let v: Vec<f64> = m.iter().filter_map(|x| x.as_float().ok().map(|f| f as f64)).collect();
        if v.len() != 4 { return Err("A page has an invalid MediaBox.".into()); }
        let (x0, y0, x1, y1) = (v[0], v[1], v[2], v[3]);
        if x1 - x0 <= 2.0 * u || y1 - y0 <= 2.0 * u { return Err("The page is smaller than its bleed.".into()); }
        let trim = [x0 + u, y0 + u, x1 - u, y1 - u];
        // Recto pages bind on the left, verso pages on the right.
        let (left, right) = if recto { (bleed_in.inside, bleed_in.outside) } else { (bleed_in.outside, bleed_in.inside) };
        for b in [bleed_in.top, bleed_in.bottom, left, right] {
            if b > u + 1e-6 { return Err("A bleed value is larger than the bleed the pages were rendered with.".into()); }
        }
        let bleed = [trim[0] - left, trim[1] - bleed_in.bottom, trim[2] + right, trim[3] + bleed_in.top];
        dict.set("MediaBox", rect(bleed));
        dict.set("CropBox", rect(bleed));
        dict.set("BleedBox", rect(bleed));
        dict.set("TrimBox", rect(trim));
    }
    Ok(pages)
}

/// Rewrite a PDF with page boxes. Returns the bytes and the page count.
pub fn boxes_only(pdf: &[u8], rendered_bleed: f64, bleed: Bleed, first_page_recto: bool) -> Result<(Vec<u8>, usize), String> {
    let mut doc = Document::load_mem(pdf).map_err(|e| format!("The PDF could not be read: {e}"))?;
    let pages = set_boxes(&mut doc, rendered_bleed, bleed, first_page_recto)?;
    let mut out = Vec::new();
    doc.save_to(&mut out).map_err(|e| format!("The PDF could not be written: {e}"))?;
    Ok((out, pages.len()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{dictionary, Stream};

    fn sample(pages: u32, w: f32, h: f32) -> Vec<u8> {
        let mut d = Document::with_version("1.4");
        let pages_id = d.new_object_id();
        let mut kids = vec![];
        for _ in 0..pages {
            let c = d.add_object(Stream::new(dictionary! {}, b"1 0 0 rg 20 20 100 100 re f".to_vec()));
            let p = d.add_object(dictionary! { "Type" => "Page", "Parent" => pages_id, "MediaBox" => vec![0.into(), 0.into(), w.into(), h.into()], "Contents" => c });
            kids.push(Object::Reference(p));
        }
        d.objects.insert(pages_id, Object::Dictionary(dictionary! { "Type" => "Pages", "Kids" => kids, "Count" => pages as i64 }));
        let cat = d.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        d.trailer.set("Root", cat);
        let mut out = vec![];
        d.save_to(&mut out).unwrap();
        out
    }
    const B: Bleed = Bleed { top: 9.0, bottom: 9.0, outside: 9.0, inside: 0.0 };

    #[test]
    fn boxes_follow_binding_side_and_alternate() {
        let (out, n) = boxes_only(&sample(2, 450.0, 666.0), 9.0, B, true).unwrap();
        assert_eq!(n, 2);
        let d = Document::load_mem(&out).unwrap();
        let pg = d.get_pages();
        let get = |n: u32, k: &[u8]| -> Vec<f32> {
            d.get_object(pg[&n]).unwrap().as_dict().unwrap().get(k).unwrap().as_array().unwrap().iter().map(|x| x.as_float().unwrap()).collect()
        };
        assert_eq!(get(1, b"TrimBox"), vec![9.0, 9.0, 441.0, 657.0]);
        assert_eq!(get(1, b"BleedBox"), vec![9.0, 0.0, 450.0, 666.0]); // recto: no bleed on the left
        assert_eq!(get(1, b"MediaBox"), get(1, b"BleedBox"));
        assert_eq!(get(2, b"BleedBox"), vec![0.0, 0.0, 441.0, 666.0]); // verso: none on the right
    }

    #[test]
    fn rejects_bad_inputs() {
        assert!(boxes_only(b"not a pdf", 9.0, B, true).is_err());
        let mut b = B; b.top = 20.0;
        assert!(boxes_only(&sample(1, 450.0, 666.0), 9.0, b, true).unwrap_err().contains("bleed"));
        assert!(boxes_only(&sample(1, 10.0, 10.0), 9.0, B, true).is_err());
    }
}
