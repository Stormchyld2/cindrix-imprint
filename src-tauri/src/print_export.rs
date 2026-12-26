//! Print PDF finishing for the export command: page boxes with bleed (general print PDF) and
//! PDF/X-4 structure plus CMYK conversion. Runs after the WebView2 PDF is written and before the
//! file is moved into place, so a failure leaves the destination untouched.

use crate::pdfx::{self, Bleed, FinishOptions};
use crate::pdfx_color::{ColorReport, Converter, residual_rgb};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintRequest {
    /// "print" (page boxes only) or "x4".
    pub standard: String,
    /// Bleed the pages were rendered with, in inches (uniform on all four sides).
    pub rendered_bleed_in: f64,
    pub top_in: f64,
    pub bottom_in: f64,
    pub outside_in: f64,
    pub inside_in: f64,
    pub icc_path: Option<String>,
    pub max_ink: Option<f64>,
    pub title: String,
    pub first_page_recto: bool,
}

#[derive(Serialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PrintSummary {
    pub standard: String,
    pub boxes: bool,
    pub output_intent: bool,
    pub operators_converted: usize,
    pub images_converted: usize,
    pub images_not_converted: usize,
    pub shadings_converted: usize,
    pub shadings_not_converted: usize,
    pub rgb_remaining: usize,
    pub notes: Vec<String>,
}

const PT: f64 = 72.0;

fn utc_stamp() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let (days, rem) = (secs.div_euclid(86400), secs.rem_euclid(86400));
    // civil-from-days (public-domain calendar arithmetic)
    let z = days + 719468; let era = z.div_euclid(146097); let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365; let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1; let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}{m:02}{d:02}{:02}{:02}{:02}", rem / 3600, rem % 3600 / 60, rem % 60)
}

fn document_id(bytes: &[u8], stamp: &str) -> String {
    let fnv = |seed: u64| { let mut h = seed; for b in bytes.iter().chain(stamp.as_bytes()) { h ^= *b as u64; h = h.wrapping_mul(0x100000001b3); } h };
    format!("{:016x}{:016x}", fnv(0xcbf29ce484222325), fnv(0x84222325cbf29ce4))
}

/// Replace the PDF at `path` with its print-finished version. Returns what was done.
pub fn apply(req: &PrintRequest, path: &Path) -> Result<PrintSummary, String> {
    let src = std::fs::read(path).map_err(|e| format!("The exported PDF could not be read for finishing: {e}"))?;
    let bleed = Bleed { top: req.top_in * PT, bottom: req.bottom_in * PT, outside: req.outside_in * PT, inside: req.inside_in * PT };
    let u = req.rendered_bleed_in * PT;
    let mut sum = PrintSummary { standard: req.standard.clone(), boxes: true, ..Default::default() };
    let out = match req.standard.as_str() {
        "print" => pdfx::boxes_only(&src, u, bleed, req.first_page_recto)?.0,
        "x4" => {
            let icc_path = req.icc_path.as_deref().filter(|p| !p.is_empty()).ok_or("PDF/X-4 needs an output profile (ICC file). Choose one in the print settings; nothing was exported.")?;
            let meta = std::fs::metadata(icc_path).map_err(|e| format!("The output profile {icc_path} could not be read: {e}"))?;
            if meta.len() > 32 * 1024 * 1024 { return Err("The output profile is larger than 32 MB; choose a normal ICC profile.".into()); }
            let icc = std::fs::read(icc_path).map_err(|e| format!("The output profile {icc_path} could not be read: {e}"))?;
            let conv = Converter::new(&icc, req.max_ink.unwrap_or(300.0))?;
            let mut doc = lopdf::Document::load_mem(&src).map_err(|e| format!("The PDF could not be read for finishing: {e}"))?;
            let mut rep = ColorReport::default();
            conv.convert_document(&mut doc, &mut rep);
            let mut mid = Vec::new();
            doc.save_to(&mut mid).map_err(|e| format!("The PDF could not be written: {e}"))?;
            let stamp = utc_stamp();
            let o = FinishOptions {
                rendered_bleed: u, bleed, title: &req.title, producer: "Cindrix Imprint", icc_profile: &icc,
                condition_identifier: "Custom", condition_info: &format!("Output profile chosen by the author: {}", Path::new(icc_path).file_name().and_then(|n| n.to_str()).unwrap_or("profile")),
                timestamp: &stamp, document_id: &document_id(&mid, &stamp), first_page_recto: req.first_page_recto,
            };
            let (out, _) = pdfx::finish(&mid, &o)?;
            let check = lopdf::Document::load_mem(&out).map_err(|e| format!("The finished PDF does not reopen: {e}"))?;
            sum.output_intent = true;
            sum.operators_converted = rep.operators_converted; sum.images_converted = rep.images_converted; sum.images_not_converted = rep.images_not_converted;
            sum.shadings_converted = rep.shadings_converted; sum.shadings_not_converted = rep.shadings_not_converted;
            sum.rgb_remaining = residual_rgb(&check);
            sum.notes = rep.notes;
            out
        }
        other => return Err(format!("The print standard \"{other}\" is not available in this build.")),
    };
    // Write next to the target, then replace, so a failure never leaves a half-written file.
    let tmp = path.with_extension("finishing.tmp");
    std::fs::write(&tmp, &out).map_err(|e| format!("The finished PDF could not be written: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| { let _ = std::fs::remove_file(&tmp); format!("The finished PDF could not be saved: {e}") })?;
    Ok(sum)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stamp_and_id_have_the_required_shape() {
        let s = utc_stamp();
        assert_eq!(s.len(), 14); assert!(s.chars().all(|c| c.is_ascii_digit()));
        let id = document_id(b"abc", &s);
        assert_eq!(id.len(), 32); assert!(id.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(document_id(b"abd", &s), id);
    }

    #[test]
    fn x4_without_a_profile_is_refused_and_leaves_the_file() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.pdf");
        let sample = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests-data/skia-sample.pdf")).unwrap();
        std::fs::write(&p, &sample).unwrap();
        let req = PrintRequest { standard: "x4".into(), rendered_bleed_in: 0.0, top_in: 0.0, bottom_in: 0.0, outside_in: 0.0, inside_in: 0.0, icc_path: None, max_ink: None, title: "t".into(), first_page_recto: true };
        assert!(apply(&req, &p).unwrap_err().contains("output profile"));
        assert_eq!(std::fs::read(&p).unwrap(), sample);
    }

    #[test]
    fn print_standard_sets_boxes_and_x1a_is_not_available() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.pdf");
        std::fs::write(&p, std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/tests-data/skia-sample.pdf")).unwrap()).unwrap();
        let mut req = PrintRequest { standard: "print".into(), rendered_bleed_in: 0.125, top_in: 0.125, bottom_in: 0.125, outside_in: 0.125, inside_in: 0.0, icc_path: None, max_ink: None, title: "t".into(), first_page_recto: true };
        let s = apply(&req, &p).unwrap();
        assert!(s.boxes && !s.output_intent);
        let doc = lopdf::Document::load_mem(&std::fs::read(&p).unwrap()).unwrap();
        let page = doc.get_pages()[&1];
        let tb = doc.get_object(page).unwrap().as_dict().unwrap().get(b"TrimBox").unwrap().as_array().unwrap().iter().map(|x| x.as_float().unwrap()).collect::<Vec<_>>();
        assert_eq!(tb, vec![9.0, 9.0, 423.0, 639.0]);
        req.standard = "x1a".into();
        assert!(apply(&req, &p).unwrap_err().contains("not available"));
    }
}

/// Let the author pick the output profile (an ICC file). Profiles are never bundled with the app.
#[tauri::command]
pub async fn icc_choose(start_dir: Option<String>) -> Result<Option<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new().set_title("Choose the printer's output profile (ICC)").add_filter("ICC colour profile", &["icc", "icm"]);
    if let Some(d) = start_dir.filter(|d| Path::new(d).is_dir()) { dialog = dialog.set_directory(d); }
    Ok(dialog.pick_file().await.map(|f| f.path().to_string_lossy().into_owned()))
}
