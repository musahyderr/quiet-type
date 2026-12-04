//! Plays encrypted recordings in the app window without a plain copy on disk.
//!
//! The window asks for `qtrec://localhost/<file name>` (on Windows
//! `http://qtrec.localhost/<file name>`, which `convertFileSrc(name, "qtrec")`
//! builds). The app decrypts the recording in memory and answers with the WAV
//! bytes, honouring `Range` so seeking works. Nothing goes through base64 or
//! JSON, and the answer is marked not to be cached.

use std::path::Path;

use tauri::http::{header, Request, Response, StatusCode};

use crate::qt::recordings::{read_sealed_bytes_with, validate_recording_name};
use crate::qt::vault::{self, Vault};

/// The URI scheme the window uses for recordings.
pub const SCHEME: &str = "qtrec";

/// Answers one request from the window for a recording in `recordings_dir`.
pub fn respond(recordings_dir: &Path, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    respond_with(vault::get(), recordings_dir, request)
}

pub fn respond_with(
    v: Option<&Vault>,
    recordings_dir: &Path,
    request: &Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    let name = request.uri().path().trim_start_matches('/');
    if validate_recording_name(name).is_err() {
        return status(StatusCode::BAD_REQUEST);
    }
    let path = recordings_dir.join(name);
    if !path.is_file() {
        return status(StatusCode::NOT_FOUND);
    }
    let bytes = match read_sealed_bytes_with(v, &path) {
        Ok(b) => b,
        Err(e) => {
            log::warn!("recording {name} can't be played: {e:#}");
            return status(StatusCode::FORBIDDEN);
        }
    };
    let total = bytes.len();
    let range = request
        .headers()
        .get(header::RANGE)
        .and_then(|h| h.to_str().ok());
    let base = || {
        Response::builder()
            .header(header::CONTENT_TYPE, "audio/wav")
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CACHE_CONTROL, "no-store")
    };
    let built = match range {
        None => base().status(StatusCode::OK).body(bytes),
        Some(r) => match parse_range(r, total) {
            Some((start, end)) => base()
                .status(StatusCode::PARTIAL_CONTENT)
                .header(
                    header::CONTENT_RANGE,
                    format!("bytes {start}-{end}/{total}"),
                )
                .body(bytes[start..=end].to_vec()),
            None => base()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{total}"))
                .body(Vec::new()),
        },
    };
    built.unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut r = Response::new(Vec::new());
    *r.status_mut() = code;
    r
}

/// One `bytes=` range as inclusive (start, end) within `total`, or `None` if
/// it can't be served. Only the first range of a list is used.
fn parse_range(header: &str, total: usize) -> Option<(usize, usize)> {
    let spec = header
        .trim()
        .strip_prefix("bytes=")?
        .split(',')
        .next()?
        .trim();
    let (a, b) = spec.split_once('-')?;
    if total == 0 {
        return None;
    }
    let (start, end) = match (a.trim(), b.trim()) {
        ("", "") => return None,
        // Last n bytes.
        ("", n) => {
            let n: usize = n.parse().ok()?;
            if n == 0 {
                return None;
            }
            (total.saturating_sub(n), total - 1)
        }
        (s, "") => (s.parse().ok()?, total - 1),
        (s, e) => (s.parse().ok()?, e.parse::<usize>().ok()?.min(total - 1)),
    };
    (start <= end && start < total).then_some((start, end))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::qt::vault::test_vault;

    fn get(name: &str, range: Option<&str>) -> Request<Vec<u8>> {
        let mut b = Request::builder().uri(format!("qtrec://localhost/{name}"));
        if let Some(r) = range {
            b = b.header(header::RANGE, r);
        }
        b.body(Vec::new()).unwrap()
    }

    fn folder_with_recording(v: &Vault) -> (tempfile::TempDir, Vec<u8>) {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("handy-1.wav");
        crate::qt::recordings::save_sealed_wav_with(Some(v), &p, &[0.25; 100]).unwrap();
        let plain = read_sealed_bytes_with(Some(v), &p).unwrap();
        (d, plain)
    }

    #[test]
    fn serves_the_decrypted_wav() {
        let v = test_vault();
        let (d, plain) = folder_with_recording(&v);
        let r = respond_with(Some(&v), d.path(), &get("handy-1.wav", None));
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(r.body(), &plain);
        assert!(r.body().starts_with(b"RIFF"));
        assert_eq!(r.headers()[header::CACHE_CONTROL], "no-store");
    }

    #[test]
    fn serves_byte_ranges() {
        let v = test_vault();
        let (d, plain) = folder_with_recording(&v);
        let r = respond_with(Some(&v), d.path(), &get("handy-1.wav", Some("bytes=4-11")));
        assert_eq!(r.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(r.body(), &plain[4..=11]);
        let total = plain.len();
        assert_eq!(
            r.headers()[header::CONTENT_RANGE],
            format!("bytes 4-11/{total}").as_str()
        );
        let tail = respond_with(Some(&v), d.path(), &get("handy-1.wav", Some("bytes=-10")));
        assert_eq!(tail.body(), &plain[total - 10..]);
        let bad = respond_with(
            Some(&v),
            d.path(),
            &get("handy-1.wav", Some(&format!("bytes={total}-"))),
        );
        assert_eq!(bad.status(), StatusCode::RANGE_NOT_SATISFIABLE);
    }

    #[test]
    fn refuses_bad_names_missing_files_and_a_locked_vault() {
        let v = test_vault();
        let (d, _) = folder_with_recording(&v);
        let bad = respond_with(Some(&v), d.path(), &get("..%2Fx.wav", None));
        assert_eq!(bad.status(), StatusCode::BAD_REQUEST);
        let missing = respond_with(Some(&v), d.path(), &get("handy-2.wav", None));
        assert_eq!(missing.status(), StatusCode::NOT_FOUND);
        let locked = respond_with(None, d.path(), &get("handy-1.wav", None));
        assert_eq!(locked.status(), StatusCode::FORBIDDEN);
        assert!(locked.body().is_empty());
    }

    #[test]
    fn range_parsing() {
        assert_eq!(parse_range("bytes=0-", 10), Some((0, 9)));
        assert_eq!(parse_range("bytes=2-100", 10), Some((2, 9)));
        assert_eq!(parse_range("bytes=-3", 10), Some((7, 9)));
        assert_eq!(parse_range("bytes=-30", 10), Some((0, 9)));
        assert_eq!(parse_range("bytes=5-2", 10), None);
        assert_eq!(parse_range("bytes=10-", 10), None);
        assert_eq!(parse_range("items=0-1", 10), None);
        assert_eq!(parse_range("bytes=0-0", 0), None);
    }
}
