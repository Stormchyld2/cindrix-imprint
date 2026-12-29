//! Print PDF finishing for the export command: page boxes with bleed. Runs after the WebView2 PDF is written
//! and before the file is moved into place, so a failure leaves the destination untouched.
//!
//! Imprint has no PDF/X engine and does not convert colour (owner decision, 2026-12-26): CMYK, ICC profiles,
//! ink limits, pure-black text and PDF/X compliance need external conversion and verification.

use crate::page_boxes::{self, Bleed};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintRequest {
    /// Bleed the pages were rendered with, in inches (uniform on all four sides).
    pub rendered_bleed_in: f64,
    pub top_in: f64,
    pub bottom_in: f64,
    pub outside_in: f64,
    pub inside_in: f64,
    pub first_page_recto: bool,
}

#[derive(Serialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PrintSummary { pub boxes: bool }

const PT: f64 = 72.0;

/// Replace the PDF at `path` with a version that has trim and bleed boxes.
pub fn apply(req: &PrintRequest, path: &Path) -> Result<PrintSummary, String> {
    let src = std::fs::read(path).map_err(|e| format!("The exported PDF could not be read for finishing: {e}"))?;
    let bleed = Bleed { top: req.top_in * PT, bottom: req.bottom_in * PT, outside: req.outside_in * PT, inside: req.inside_in * PT };
    let (out, _) = page_boxes::boxes_only(&src, req.rendered_bleed_in * PT, bleed, req.first_page_recto)?;
    // Write next to the target, then replace, so a failure never leaves a half-written file.
    let tmp = path.with_extension("finishing.tmp");
    std::fs::write(&tmp, &out).map_err(|e| format!("The finished PDF could not be written: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("The finished PDF could not be saved: {e}") })?;
    Ok(PrintSummary { boxes: true })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boxes_are_written_into_a_real_chromium_pdf() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.pdf");
        std::fs::write(&p, std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests-data/skia-sample.pdf")).unwrap()).unwrap();
        let req = PrintRequest { rendered_bleed_in: 0.125, top_in: 0.125, bottom_in: 0.125, outside_in: 0.125, inside_in: 0.0, first_page_recto: true };
        assert!(apply(&req, &p).unwrap().boxes);
        let doc = lopdf::Document::load_mem(&std::fs::read(&p).unwrap()).unwrap();
        let page = doc.get_pages()[&1];
        let tb = doc.get_object(page).unwrap().as_dict().unwrap().get(b"TrimBox").unwrap().as_array().unwrap().iter().map(|x| x.as_float().unwrap()).collect::<Vec<_>>();
        assert_eq!(tb, vec![9.0, 9.0, 423.0, 639.0]);
        assert!(!d.path().join("a.finishing.tmp").exists());
    }

    #[test]
    fn a_failure_leaves_the_file_untouched() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.pdf");
        std::fs::write(&p, b"%PDF-1.4 broken").unwrap();
        let req = PrintRequest { rendered_bleed_in: 0.125, top_in: 0.125, bottom_in: 0.125, outside_in: 0.125, inside_in: 0.0, first_page_recto: true };
        assert!(apply(&req, &p).is_err());
        assert_eq!(std::fs::read(&p).unwrap(), b"%PDF-1.4 broken");
    }
}
