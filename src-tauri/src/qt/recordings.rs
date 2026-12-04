//! Encrypted recordings: each WAV in `recordings/` is sealed with the local key
//! under its own file name (see `vault`), so names in `history.db` stay as they
//! were and a file renamed to another entry's name can't be opened.
//! Recordings made before encryption are plain WAVs and still read.
//!
//! Each public function uses the app's vault; the `_with` forms take one, for tests.

use std::fs;
use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use anyhow::{anyhow, bail, Context, Result};
use hound::{WavReader, WavSpec, WavWriter};

use crate::qt::vault::{self, is_sealed_bytes, Vault};

/// The format every recording is saved in (same as `audio_toolkit::save_wav_file`).
const SPEC: WavSpec = WavSpec {
    channels: 1,
    sample_rate: 16000,
    bits_per_sample: 16,
    sample_format: hound::SampleFormat::Int,
};

fn aad_for(path: &Path) -> Result<String> {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| anyhow!("recording path has no file name"))
}

fn locked() -> anyhow::Error {
    anyhow!("recordings are locked (the encryption key is unavailable)")
}

/// Writes `bytes` beside `path`, flushes them to disk, then renames the file
/// into place, so neither a crash nor a power cut can leave half a file where
/// the only copy was. The temp file is removed if anything fails.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path)
    })()
    .with_context(|| format!("saving {}", path.display()));
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn encode_wav(samples: &[f32]) -> Result<Vec<u8>> {
    let mut cursor = Cursor::new(Vec::with_capacity(44 + samples.len() * 2));
    {
        let mut writer = WavWriter::new(&mut cursor, SPEC)?;
        for sample in samples {
            writer.write_sample((sample * i16::MAX as f32) as i16)?;
        }
        writer.finalize()?;
    }
    Ok(cursor.into_inner())
}

fn decode_wav(bytes: Vec<u8>) -> Result<Vec<f32>> {
    WavReader::new(Cursor::new(bytes))?
        .into_samples::<i16>()
        .map(|s| s.map(|v| v as f32 / i16::MAX as f32))
        .collect::<Result<Vec<f32>, _>>()
        .map_err(Into::into)
}

/// Saves `samples` as an encrypted WAV at `path`. Writes nothing when the
/// vault is locked (never a plain recording).
pub fn save_sealed_wav(path: &Path, samples: &[f32]) -> Result<()> {
    save_sealed_wav_with(vault::get(), path, samples)
}

pub fn save_sealed_wav_with(v: Option<&Vault>, path: &Path, samples: &[f32]) -> Result<()> {
    let v = v.ok_or_else(locked)?;
    let sealed = v.seal_bytes_owned(&aad_for(path)?, encode_wav(samples)?);
    write_atomic(path, &sealed)?;
    log::debug!("Saved encrypted recording: {:?}", path.file_name());
    Ok(())
}

/// The recording's plain WAV bytes (decrypted, or as-is if it predates encryption).
pub fn read_sealed_bytes(path: &Path) -> Result<Vec<u8>> {
    read_sealed_bytes_with(vault::get(), path)
}

pub fn read_sealed_bytes_with(v: Option<&Vault>, path: &Path) -> Result<Vec<u8>> {
    let stored = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
    if !is_sealed_bytes(&stored) {
        return Ok(stored);
    }
    v.ok_or_else(locked)?
        .open_bytes_owned(&aad_for(path)?, stored)
}

/// The recording's samples, like `audio_toolkit::read_wav_samples`.
pub fn read_sealed_wav_samples(path: &Path) -> Result<Vec<f32>> {
    read_sealed_wav_samples_with(vault::get(), path)
}

pub fn read_sealed_wav_samples_with(v: Option<&Vault>, path: &Path) -> Result<Vec<f32>> {
    decode_wav(read_sealed_bytes_with(v, path)?)
}

/// Reads the recording back and checks it holds `expected_samples` samples.
pub fn verify_sealed_wav(path: &Path, expected_samples: usize) -> Result<()> {
    verify_sealed_wav_with(vault::get(), path, expected_samples)
}

pub fn verify_sealed_wav_with(
    v: Option<&Vault>,
    path: &Path,
    expected_samples: usize,
) -> Result<()> {
    let actual = WavReader::new(Cursor::new(read_sealed_bytes_with(v, path)?))?.len() as usize;
    if actual != expected_samples {
        bail!("WAV sample count mismatch: expected {expected_samples}, got {actual}");
    }
    Ok(())
}

/// Encrypts a plain recording where it lies. Does nothing if already sealed.
pub fn seal_file_in_place_with(v: &Vault, path: &Path) -> Result<()> {
    let stored = fs::read(path).with_context(|| format!("reading {}", path.display()))?;
    if is_sealed_bytes(&stored) {
        return Ok(());
    }
    let aad = aad_for(path)?;
    write_atomic(path, &v.seal_bytes_owned(&aad, stored))
}

/// Accepts only a bare file name, so a command can't reach outside
/// `recordings/` (no folders, `..`, or drive prefixes like `C:name`).
pub fn validate_recording_name(name: &str) -> Result<(), String> {
    let mut parts = Path::new(name).components();
    let bare = matches!(
        (parts.next(), parts.next()),
        (Some(std::path::Component::Normal(_)), None)
    );
    if !bare || name.contains(['/', '\\', ':']) || name.contains("..") {
        return Err("Invalid recording name".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::qt::vault::{is_sealed_bytes, test_vault};

    fn approx(a: &[f32], b: &[f32]) -> bool {
        a.len() == b.len() && a.iter().zip(b).all(|(x, y)| (x - y).abs() < 1e-3)
    }

    #[test]
    fn sealed_wav_round_trips_samples() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("handy-1.wav");
        let input = [0.0, 0.5, -0.5, 0.25];
        save_sealed_wav_with(Some(&v), &p, &input).unwrap();
        assert!(is_sealed_bytes(&std::fs::read(&p).unwrap()));
        let back = read_sealed_wav_samples_with(Some(&v), &p).unwrap();
        assert!(approx(&back, &input), "{back:?}");
        verify_sealed_wav_with(Some(&v), &p, input.len()).unwrap();
        assert!(verify_sealed_wav_with(Some(&v), &p, input.len() + 1).is_err());
    }

    #[test]
    fn locked_vault_writes_nothing() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("handy-1.wav");
        assert!(save_sealed_wav_with(None, &p, &[0.1]).is_err());
        assert!(!p.exists());
        assert_eq!(std::fs::read_dir(d.path()).unwrap().count(), 0);
    }

    #[test]
    fn plaintext_wav_still_reads() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("old.wav");
        crate::audio_toolkit::save_wav_file(&p, &[0.5, -0.5]).unwrap();
        let back = read_sealed_wav_samples_with(Some(&v), &p).unwrap();
        assert!(approx(&back, &[0.5, -0.5]));
    }

    #[test]
    fn corrupted_recording_errors_without_panic() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("handy-2.wav");
        save_sealed_wav_with(Some(&v), &p, &[0.1; 400]).unwrap();
        let mut b = std::fs::read(&p).unwrap();
        let mid = b.len() / 2;
        b[mid] ^= 0xff;
        std::fs::write(&p, &b).unwrap();
        assert!(read_sealed_wav_samples_with(Some(&v), &p).is_err());
        assert!(read_sealed_bytes_with(Some(&v), &p).is_err());
    }

    #[test]
    fn sealed_recording_needs_the_vault() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("handy-3.wav");
        save_sealed_wav_with(Some(&v), &p, &[0.1]).unwrap();
        assert!(read_sealed_bytes_with(None, &p).is_err());
    }

    #[test]
    fn renamed_recording_fails() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let a = d.path().join("handy-a.wav");
        let b = d.path().join("handy-b.wav");
        save_sealed_wav_with(Some(&v), &a, &[0.1]).unwrap();
        std::fs::rename(&a, &b).unwrap();
        assert!(read_sealed_bytes_with(Some(&v), &b).is_err());
    }

    #[test]
    fn seal_in_place_is_idempotent() {
        let v = test_vault();
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("old.wav");
        crate::audio_toolkit::save_wav_file(&p, &[0.5, -0.5]).unwrap();
        seal_file_in_place_with(&v, &p).unwrap();
        let once = std::fs::read(&p).unwrap();
        assert!(is_sealed_bytes(&once));
        seal_file_in_place_with(&v, &p).unwrap();
        assert_eq!(std::fs::read(&p).unwrap(), once);
        assert!(approx(
            &read_sealed_wav_samples_with(Some(&v), &p).unwrap(),
            &[0.5, -0.5]
        ));
    }

    #[test]
    fn recording_names_reject_path_tricks() {
        assert!(validate_recording_name("../x.wav").is_err());
        assert!(validate_recording_name("a/b.wav").is_err());
        assert!(validate_recording_name("a\\b.wav").is_err());
        assert!(validate_recording_name("").is_err());
        assert!(validate_recording_name("C:x.wav").is_err());
        assert!(validate_recording_name(".").is_err());
        assert!(validate_recording_name("handy-1.wav").is_ok());
    }
}
