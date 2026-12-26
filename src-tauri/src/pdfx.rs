//! Print-PDF finishing stage (PDF/X-4 structure).
//!
//! Written independently from the published standards and library documentation
//! (see docs/research/PDF-X-TECHNICAL-SPECIFICATION.md). No GPL/AGPL source was consulted.
//! This stage does not convert colour: DeviceRGB content stays as written, so the
//! result is NOT claimed to be PDF/X compliant until the colour stage and an
//! independent check exist. `finish` reports what it did and what remains.

use lopdf::{dictionary, Document, Object, ObjectId, Stream};

/// Per-edge bleed in points. `inside` is the binding edge and normally 0.
#[derive(Clone, Copy, Debug)]
pub struct Bleed {
    pub top: f64,
    pub bottom: f64,
    pub outside: f64,
    pub inside: f64,
}

pub struct FinishOptions<'a> {
    /// Uniform bleed the page was rendered with (media box = trim + 2 × this).
    pub rendered_bleed: f64,
    pub bleed: Bleed,
    pub title: &'a str,
    pub producer: &'a str,
    /// Author-supplied output profile bytes (ICC). Never bundled.
    pub icc_profile: &'a [u8],
    pub condition_identifier: &'a str,
    pub condition_info: &'a str,
    /// `YYYYMMDDHHmmSS` (UTC), supplied by the caller so the output is reproducible.
    pub timestamp: &'a str,
    /// 32 hex characters used for the trailer ID and XMP document id.
    pub document_id: &'a str,
    /// True when page 1 is a right-hand (recto) page.
    pub first_page_recto: bool,
}

#[derive(Debug, PartialEq)]
pub struct FinishReport {
    pub pages: usize,
    pub output_components: i64,
    pub remaining: Vec<&'static str>,
}

fn components(icc: &[u8]) -> Result<i64, String> {
    if icc.len() < 128 || &icc[36..40] != b"acsp" {
        return Err("The output profile is not a valid ICC profile.".into());
    }
    match &icc[16..20] {
        b"CMYK" => Ok(4),
        b"RGB " => Ok(3),
        b"GRAY" => Ok(1),
        _ => Err("The output profile uses a colour space that print output cannot use.".into()),
    }
}

fn rect(v: [f64; 4]) -> Object {
    Object::Array(v.iter().map(|x| Object::Real(*x)).collect())
}

fn pdf_date(ts: &str) -> String { format!("D:{ts}Z") }

fn iso_date(ts: &str) -> String {
    format!("{}-{}-{}T{}:{}:{}Z", &ts[0..4], &ts[4..6], &ts[6..8], &ts[8..10], &ts[10..12], &ts[12..14])
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn xmp(o: &FinishOptions) -> String {
    let d = iso_date(o.timestamp);
    format!(
        "<?xpacket begin=\"\u{feff}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>\n<x:xmpmeta xmlns:x=\"adobe:ns:meta/\"><rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\n<rdf:Description rdf:about=\"\" xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\" xmlns:pdf=\"http://ns.adobe.com/pdf/1.3/\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:xmpMM=\"http://ns.adobe.com/xap/1.0/mm/\" xmlns:pdfxid=\"http://www.npes.org/pdfx/ns/id/\">\n<dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">{t}</rdf:li></rdf:Alt></dc:title>\n<xmp:CreateDate>{d}</xmp:CreateDate><xmp:ModifyDate>{d}</xmp:ModifyDate><xmp:MetadataDate>{d}</xmp:MetadataDate><xmp:CreatorTool>{p}</xmp:CreatorTool>\n<pdf:Producer>{p}</pdf:Producer><pdf:Trapped>False</pdf:Trapped>\n<xmpMM:DocumentID>uuid:{id}</xmpMM:DocumentID><xmpMM:InstanceID>uuid:{id}</xmpMM:InstanceID>\n<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>\n</rdf:Description></rdf:RDF></x:xmpmeta>\n<?xpacket end=\"w\"?>",
        t = esc(o.title), p = esc(o.producer), id = o.document_id, d = d
    )
}

/// Set MediaBox, CropBox, BleedBox and TrimBox on every page. Returns the page list.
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

/// Boxes only (general print PDF): no colour change, no output intent, not PDF/X.
pub fn boxes_only(pdf: &[u8], rendered_bleed: f64, bleed: Bleed, first_page_recto: bool) -> Result<(Vec<u8>, usize), String> {
    let mut doc = Document::load_mem(pdf).map_err(|e| format!("The PDF could not be read: {e}"))?;
    let pages = set_boxes(&mut doc, rendered_bleed, bleed, first_page_recto)?;
    let mut out = Vec::new();
    doc.save_to(&mut out).map_err(|e| format!("The PDF could not be written: {e}"))?;
    Ok((out, pages.len()))
}

/// Set page boxes, version, identification, metadata and the output intent.
pub fn finish(pdf: &[u8], o: &FinishOptions) -> Result<(Vec<u8>, FinishReport), String> {
    if o.document_id.len() != 32 || !o.document_id.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("document id must be 32 hex characters".into());
    }
    if o.timestamp.len() != 14 || !o.timestamp.chars().all(|c| c.is_ascii_digit()) {
        return Err("timestamp must be YYYYMMDDHHmmSS".into());
    }
    let n = components(o.icc_profile)?;
    let mut doc = Document::load_mem(pdf).map_err(|e| format!("The PDF could not be read: {e}"))?;
    let pages = set_boxes(&mut doc, o.rendered_bleed, o.bleed, o.first_page_recto)?;

    // Output intent with the embedded profile.
    let icc_id = doc.add_object(Stream::new(dictionary! { "N" => n }, o.icc_profile.to_vec()));
    let oi = doc.add_object(dictionary! {
        "Type" => "OutputIntent",
        "S" => "GTS_PDFX",
        "OutputConditionIdentifier" => Object::string_literal(o.condition_identifier),
        "Info" => Object::string_literal(o.condition_info),
        "DestOutputProfile" => icc_id,
    });
    let meta = doc.add_object(Stream::new(
        dictionary! { "Type" => "Metadata", "Subtype" => "XML" },
        xmp(o).into_bytes(),
    ).with_compression(false));

    let root_id = doc.trailer.get(b"Root").and_then(|r| r.as_reference()).map_err(|e| e.to_string())?;
    let root = doc.get_object_mut(root_id).and_then(|x| x.as_dict_mut()).map_err(|e| e.to_string())?;
    root.set("OutputIntents", vec![Object::Reference(oi)]);
    root.set("Metadata", meta);

    let info = dictionary! {
        "Title" => Object::string_literal(o.title),
        "Producer" => Object::string_literal(o.producer),
        "Creator" => Object::string_literal(o.producer),
        "CreationDate" => Object::string_literal(pdf_date(o.timestamp)),
        "ModDate" => Object::string_literal(pdf_date(o.timestamp)),
        "Trapped" => "False",
    };
    let info_id = doc.add_object(info);
    doc.trailer.set("Info", info_id);
    let idb = Object::String(
        (0..16).map(|i| u8::from_str_radix(&o.document_id[i * 2..i * 2 + 2], 16).unwrap()).collect(),
        lopdf::StringFormat::Hexadecimal,
    );
    doc.trailer.set("ID", vec![idb.clone(), idb]);
    doc.version = "1.6".into();

    let mut out = Vec::new();
    doc.save_to(&mut out).map_err(|e| format!("The PDF could not be written: {e}"))?;
    Ok((out, FinishReport {
        pages: pages.len(),
        output_components: n,
        remaining: vec![
            "colour conversion to the output profile (content stays DeviceRGB until the colour stage exists)",
            "font, image-resolution and ink checks (preflight not built yet)",
            "independent PDF/X validation",
        ],
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn profile() -> Vec<u8> { lcms2::Profile::new_srgb().icc().unwrap() }

    fn opts<'a>(icc: &'a [u8]) -> FinishOptions<'a> {
        FinishOptions {
            rendered_bleed: 9.0,
            bleed: Bleed { top: 9.0, bottom: 9.0, outside: 9.0, inside: 0.0 },
            title: "T & <Book>", producer: "Cindrix Imprint", icc_profile: icc,
            condition_identifier: "Custom", condition_info: "Test profile",
            timestamp: "20261226120000", document_id: "00112233445566778899aabbccddeeff",
            first_page_recto: true,
        }
    }

    #[test]
    fn boxes_follow_binding_side_and_alternate() {
        let icc = profile();
        let (out, rep) = finish(&sample(2, 450.0, 666.0), &opts(&icc)).unwrap();
        assert_eq!(rep.pages, 2);
        let d = Document::load_mem(&out).unwrap();
        assert_eq!(d.version, "1.6");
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
    fn identification_and_output_intent_are_written() {
        let icc = profile();
        let (out, _) = finish(&sample(1, 450.0, 666.0), &opts(&icc)).unwrap();
        let d = Document::load_mem(&out).unwrap();
        let root = d.catalog().unwrap();
        let oi = d.get_object(root.get(b"OutputIntents").unwrap().as_array().unwrap()[0].as_reference().unwrap()).unwrap().as_dict().unwrap();
        assert_eq!(oi.get(b"S").unwrap().as_name().unwrap(), b"GTS_PDFX");
        let prof = d.get_object(oi.get(b"DestOutputProfile").unwrap().as_reference().unwrap()).unwrap().as_stream().unwrap();
        assert_eq!(prof.dict.get(b"N").unwrap().as_i64().unwrap(), 3);
        let xmp = d.get_object(root.get(b"Metadata").unwrap().as_reference().unwrap()).unwrap().as_stream().unwrap();
        let text = String::from_utf8(xmp.content.clone()).unwrap();
        assert!(text.contains("PDF/X-4") && text.contains("T &amp; &lt;Book&gt;"));
        assert!(d.trailer.get(b"ID").is_ok() && d.trailer.get(b"Info").is_ok());
    }

    #[test]
    fn rejects_bad_inputs_without_writing() {
        let icc = profile();
        assert!(finish(b"not a pdf", &opts(&icc)).is_err());
        assert!(finish(&sample(1, 450.0, 666.0), &opts(&[0u8; 200])).is_err());
        let mut o = opts(&icc); o.bleed.top = 20.0;
        assert!(finish(&sample(1, 450.0, 666.0), &o).unwrap_err().contains("bleed"));
        assert!(finish(&sample(1, 10.0, 10.0), &opts(&icc)).is_err());
    }
}
