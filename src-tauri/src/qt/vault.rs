//! Local encryption for history text and recordings.
//!
//! One random 256-bit key per user, made on first start and never sent
//! anywhere. On Windows it is stored in `vault.key` wrapped by DPAPI, so only
//! the same Windows login can unwrap it. On macOS it is wrapped by a second
//! key kept in the login Keychain (see `keywrap`). Nobody ever types or sees
//! either key. Elsewhere (Linux, not shipped yet) the file is owner-only and
//! holds the raw key.
//!
//! Formats:
//! - text:  `qte1:` + base64(nonce 12 ‖ ciphertext ‖ tag)
//! - bytes: `QTE1` ‖ nonce 12 ‖ ciphertext ‖ tag
//! - key file: `QTVK` ‖ version ‖ protected key. Version 1 is DPAPI on
//!   Windows and the raw key elsewhere; version 2 is Keychain-wrapped (macOS).
//!   A version-1 file on macOS is rewritten as version 2 when it is opened.
//!
//! Values without the prefix/magic are plaintext from before encryption and
//! are returned unchanged. Empty text stays empty.

use std::fs;
use std::io::Write;
use std::path::Path;

use aes_gcm::aead::{Aead, AeadInPlace, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce, Tag};
use anyhow::{anyhow, bail, Context, Result};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine as _;
use once_cell::sync::OnceCell;
use zeroize::Zeroizing;

const TEXT_PREFIX: &str = "qte1:";
const BYTES_MAGIC: &[u8; 4] = b"QTE1";
const KEY_MAGIC: &[u8; 4] = b"QTVK";
const NONCE_LEN: usize = 12;
const TAG_LEN: usize = 16;

/// The user's encryption key, held in memory only and wiped on drop.
pub struct Vault {
    key: Zeroizing<[u8; 32]>,
}

/// What happened when the vault was opened at startup.
#[derive(Debug)]
pub enum VaultOutcome {
    /// The existing key was unlocked.
    Opened,
    /// First start: a new key was made.
    Created,
    /// No usable key, but sealed data exists (the key file went missing, or
    /// it was damaged or made under another Windows login and was set aside):
    /// a new key was made and the old data can't be read.
    CreatedOverUnreadableData,
    /// The key file can't be read right now (e.g. access denied). It is left
    /// untouched and nothing is saved this session.
    Locked(String),
}

static VAULT: OnceCell<Vault> = OnceCell::new();

/// Opens `<app_data_dir>/vault.key` (or makes it) and keeps the key for
/// `get()`. Later calls return `Opened` without changing anything.
pub fn init(app_data_dir: &Path, has_sealed_data: bool) -> VaultOutcome {
    if VAULT.get().is_some() {
        return VaultOutcome::Opened;
    }
    let protection = platform_protection();
    let (vault, outcome) = open_or_create_with(
        &app_data_dir.join("vault.key"),
        has_sealed_data,
        protection.as_ref(),
    );
    if let Some(v) = vault {
        let _ = VAULT.set(v);
    }
    outcome
}

/// The open vault, or `None` when it is locked or not initialised.
pub fn get() -> Option<&'static Vault> {
    VAULT.get()
}

pub fn is_sealed_text(s: &str) -> bool {
    s.starts_with(TEXT_PREFIX)
}

pub fn is_sealed_bytes(b: &[u8]) -> bool {
    b.starts_with(BYTES_MAGIC)
}

/// Why an existing key file couldn't be used.
pub(crate) enum KeyError {
    /// The key can't be reached right now (may pass: access denied, file in
    /// use, the Keychain refused or is locked). The vault stays locked and the
    /// file is left alone.
    Unreadable(anyhow::Error),
    /// The file was read but holds no usable key for this login: damaged, an
    /// unknown version, wrapped under another Windows login or PC, or its
    /// Keychain wrapping key is gone.
    Unusable(anyhow::Error),
}

impl KeyError {
    fn into_inner(self) -> anyhow::Error {
        match self {
            KeyError::Unreadable(e) | KeyError::Unusable(e) => e,
        }
    }
}

/// How this OS protects the key inside `vault.key`.
pub(crate) trait KeyProtection {
    /// The key-file version `protect` writes.
    fn version(&self) -> u8;
    /// Wraps the raw key for the file.
    fn protect(&self, plain: &[u8]) -> Result<Vec<u8>>;
    /// Unwraps a file body written as `version`. Older versions this OS still
    /// reads are rewritten in the current one by the caller.
    fn unprotect(&self, version: u8, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, KeyError>;
}

fn unknown_version() -> KeyError {
    KeyError::Unusable(anyhow!("vault.key is damaged or from an unknown version"))
}

/// The protection used on this OS.
fn platform_protection() -> Box<dyn KeyProtection> {
    #[cfg(windows)]
    {
        Box::new(Dpapi)
    }
    #[cfg(target_os = "macos")]
    {
        Box::new(crate::qt::keywrap::Wrapped(
            crate::qt::keywrap::LoginKeychain,
        ))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Box::new(RawFile)
    }
}

/// Unlocks the key at `key_path`, or makes a new one if there is no file.
///
/// An existing file is never overwritten or deleted. If it can't be read, the
/// vault stays locked. If it was read but holds no usable key, it is renamed
/// to `vault.key.unusable-<time>` (kept, so it can still be restored on the PC
/// and login that made it) and a new key is made, so saving history works
/// again without the user doing anything.
pub(crate) fn open_or_create_with(
    key_path: &Path,
    has_sealed_data: bool,
    protection: &dyn KeyProtection,
) -> (Option<Vault>, VaultOutcome) {
    let locked = |what: &str, e: &dyn std::fmt::Display| {
        log::error!("vault.key {what}: {e:#}");
        (None, VaultOutcome::Locked(format!("{e:#}")))
    };
    match key_path.try_exists() {
        Err(e) => return locked("can't be checked", &e),
        Ok(true) => match read_key(key_path, protection) {
            Ok(v) => return (Some(v), VaultOutcome::Opened),
            Err(KeyError::Unreadable(e)) => return locked("can't be read", &e),
            Err(KeyError::Unusable(e)) => {
                log::error!("vault.key can't be unlocked, setting it aside: {e:#}");
                if let Err(e) = set_aside(key_path) {
                    return locked("can't be set aside", &e);
                }
            }
        },
        Ok(false) => {}
    }
    match create_key(key_path, protection) {
        Ok(v) if has_sealed_data => (Some(v), VaultOutcome::CreatedOverUnreadableData),
        Ok(v) => (Some(v), VaultOutcome::Created),
        Err(e) => {
            log::error!("vault.key can't be created: {e:#}");
            (None, VaultOutcome::Locked(format!("{e:#}")))
        }
    }
}

fn read_key(path: &Path, protection: &dyn KeyProtection) -> Result<Vault, KeyError> {
    let data = fs::read(path)
        .context("reading vault.key")
        .map_err(KeyError::Unreadable)?;
    if data.len() <= KEY_MAGIC.len() + 1 || &data[..4] != KEY_MAGIC {
        return Err(unknown_version());
    }
    let version = data[4];
    let raw = protection.unprotect(version, &data[5..])?;
    let key: [u8; 32] = raw
        .as_slice()
        .try_into()
        .map_err(|_| KeyError::Unusable(anyhow!("vault.key holds a key of the wrong size")))?;
    let key = Zeroizing::new(key);
    if version != protection.version() {
        // Fail closed: if the new protection can't be applied (the Keychain
        // refused), the old file is left as it is and the vault stays locked.
        upgrade_key_file(path, protection, &key)
            .context("protecting vault.key in the new way")
            .map_err(KeyError::Unreadable)?;
        log::info!(
            "vault.key moved to protection version {}",
            protection.version()
        );
    }
    Ok(Vault { key })
}

/// Rewrites `path` with the same key in the current protection, after checking
/// the new file unlocks to that key. The old file is replaced in one step.
fn upgrade_key_file(path: &Path, protection: &dyn KeyProtection, key: &[u8; 32]) -> Result<()> {
    let body = protection.protect(key)?;
    let back = protection
        .unprotect(protection.version(), &body)
        .map_err(KeyError::into_inner)?;
    if back.as_slice() != key {
        bail!("the newly protected key does not unlock to the same key");
    }
    let tmp = path.with_extension("key.tmp");
    let written = (|| -> Result<()> {
        let mut f = open_private(&tmp)?;
        f.write_all(&key_file(protection.version(), &body))?;
        f.sync_all()?;
        fs::rename(&tmp, path)?;
        Ok(())
    })();
    if written.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    written
}

fn key_file(version: u8, body: &[u8]) -> Vec<u8> {
    let mut file = Vec::with_capacity(5 + body.len());
    file.extend_from_slice(KEY_MAGIC);
    file.push(version);
    file.extend_from_slice(body);
    file
}

/// Renames an unusable key file out of the way, never over another file.
fn set_aside(path: &Path) -> Result<()> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    for n in 0..100u32 {
        let mut name = path.as_os_str().to_owned();
        name.push(format!(".unusable-{stamp}"));
        if n > 0 {
            name.push(format!("-{n}"));
        }
        let aside = std::path::PathBuf::from(name);
        if !aside.try_exists()? {
            fs::rename(path, &aside).context("setting vault.key aside")?;
            return Ok(());
        }
    }
    bail!("too many set-aside key files")
}

fn create_key(path: &Path, protection: &dyn KeyProtection) -> Result<Vault> {
    let mut key = Zeroizing::new([0u8; 32]);
    getrandom::getrandom(key.as_mut()).map_err(|e| anyhow!("no OS randomness: {e}"))?;
    let file = key_file(protection.version(), &protection.protect(key.as_ref())?);

    // Write a temp file, then link it into place, so a crash never leaves
    // half a key. A hard link fails if vault.key appeared meanwhile, so an
    // existing key is never replaced.
    let tmp = path.with_extension("key.tmp");
    {
        let mut f = open_private(&tmp)?;
        f.write_all(&file)?;
        f.sync_all()?;
    }
    let placed: std::io::Result<()> = match fs::hard_link(&tmp, path) {
        Ok(()) => {
            let _ = fs::remove_file(&tmp);
            Ok(())
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => Err(e),
        // Drives without hard links (e.g. a FAT32 USB stick in portable mode).
        Err(_) if matches!(path.try_exists(), Ok(false)) => fs::rename(&tmp, path),
        Err(e) => Err(e),
    };
    if let Err(e) = placed {
        let _ = fs::remove_file(&tmp);
        return Err(anyhow::Error::from(e).context("saving vault.key"));
    }
    Ok(Vault { key })
}

#[cfg(unix)]
fn open_private(path: &Path) -> Result<fs::File> {
    use std::os::unix::fs::OpenOptionsExt;
    Ok(fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(path)?)
}

#[cfg(not(unix))]
fn open_private(path: &Path) -> Result<fs::File> {
    Ok(fs::File::create(path)?)
}

/// Windows: wrap with DPAPI for the current user (no UI). Version 1.
#[cfg(windows)]
struct Dpapi;

#[cfg(windows)]
impl KeyProtection for Dpapi {
    fn version(&self) -> u8 {
        1
    }
    fn protect(&self, plain: &[u8]) -> Result<Vec<u8>> {
        dpapi::run(plain, true)
    }
    fn unprotect(&self, version: u8, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, KeyError> {
        if version != 1 {
            return Err(unknown_version());
        }
        dpapi::run(blob, false)
            .map(Zeroizing::new)
            .map_err(KeyError::Unusable)
    }
}

/// Linux (not shipped yet): not OS-protected; the file is owner-only (0600)
/// and holds the raw key. Version 1.
#[cfg(not(any(windows, target_os = "macos")))]
struct RawFile;

#[cfg(not(any(windows, target_os = "macos")))]
impl KeyProtection for RawFile {
    fn version(&self) -> u8 {
        1
    }
    fn protect(&self, plain: &[u8]) -> Result<Vec<u8>> {
        Ok(plain.to_vec())
    }
    fn unprotect(&self, version: u8, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, KeyError> {
        if version != 1 {
            return Err(unknown_version());
        }
        Ok(Zeroizing::new(blob.to_vec()))
    }
}

#[cfg(windows)]
mod dpapi {
    use anyhow::{anyhow, Result};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    pub fn run(input: &[u8], protect: bool) -> Result<Vec<u8>> {
        let blob_in = CRYPT_INTEGER_BLOB {
            cbData: input.len() as u32,
            pbData: input.as_ptr() as *mut u8,
        };
        let mut blob_out = CRYPT_INTEGER_BLOB::default();
        // SAFETY: blob_in points at `input` for the call; DPAPI allocates
        // blob_out with LocalAlloc, which we copy and free below.
        unsafe {
            if protect {
                CryptProtectData(
                    &blob_in,
                    PCWSTR::null(),
                    None,
                    None,
                    None,
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut blob_out,
                )
            } else {
                CryptUnprotectData(
                    &blob_in,
                    None,
                    None,
                    None,
                    None,
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut blob_out,
                )
            }
            .map_err(|e| anyhow!("Windows data protection failed: {e}"))?;
            let out =
                std::slice::from_raw_parts(blob_out.pbData, blob_out.cbData as usize).to_vec();
            let _ = LocalFree(Some(HLOCAL(blob_out.pbData as *mut core::ffi::c_void)));
            Ok(out)
        }
    }
}

fn random_nonce() -> [u8; NONCE_LEN] {
    let mut n = [0u8; NONCE_LEN];
    // A failing OS RNG is unrecoverable; refusing to encrypt is the safe end.
    getrandom::getrandom(&mut n).expect("OS randomness unavailable");
    n
}

impl Vault {
    fn cipher(&self) -> Aes256Gcm {
        Aes256Gcm::new_from_slice(self.key.as_ref()).expect("32-byte key")
    }

    /// nonce ‖ ciphertext ‖ tag
    fn seal_raw(&self, aad: &str, plain: &[u8]) -> Vec<u8> {
        let nonce = random_nonce();
        let ct = self
            .cipher()
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: plain,
                    aad: aad.as_bytes(),
                },
            )
            .expect("AES-GCM encryption does not fail for in-memory data");
        let mut out = Vec::with_capacity(NONCE_LEN + ct.len());
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&ct);
        out
    }

    fn open_raw(&self, aad: &str, data: &[u8]) -> Result<Vec<u8>> {
        if data.len() < NONCE_LEN + TAG_LEN {
            bail!("encrypted data is too short");
        }
        let (nonce, ct) = data.split_at(NONCE_LEN);
        self.cipher()
            .decrypt(
                Nonce::from_slice(nonce),
                Payload {
                    msg: ct,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| anyhow!("encrypted data can't be unlocked (wrong key or damaged)"))
    }

    pub fn seal_text(&self, aad: &str, plain: &str) -> String {
        if plain.is_empty() {
            return String::new();
        }
        format!(
            "{TEXT_PREFIX}{}",
            BASE64.encode(self.seal_raw(aad, plain.as_bytes()))
        )
    }

    pub fn open_text(&self, aad: &str, stored: &str) -> Result<String> {
        let Some(encoded) = stored.strip_prefix(TEXT_PREFIX) else {
            return Ok(stored.to_string());
        };
        let data = BASE64
            .decode(encoded)
            .map_err(|_| anyhow!("encrypted text is damaged"))?;
        String::from_utf8(self.open_raw(aad, &data)?)
            .map_err(|_| anyhow!("encrypted text is not valid UTF-8"))
    }

    #[cfg(test)]
    pub fn seal_bytes(&self, aad: &str, plain: &[u8]) -> Vec<u8> {
        self.seal_bytes_owned(aad, plain.to_vec())
    }

    /// Seals bytes (a recording) as `QTE1` ‖ nonce ‖ ciphertext ‖ tag,
    /// encrypting in `buf`'s own memory so a long recording is never held twice.
    pub fn seal_bytes_owned(&self, aad: &str, mut buf: Vec<u8>) -> Vec<u8> {
        const HEAD: usize = BYTES_MAGIC.len() + NONCE_LEN;
        let nonce = random_nonce();
        let len = buf.len();
        buf.reserve_exact(HEAD + TAG_LEN);
        buf.resize(len + HEAD, 0);
        buf.copy_within(0..len, HEAD);
        buf[..BYTES_MAGIC.len()].copy_from_slice(BYTES_MAGIC);
        buf[BYTES_MAGIC.len()..HEAD].copy_from_slice(&nonce);
        let tag = self
            .cipher()
            .encrypt_in_place_detached(Nonce::from_slice(&nonce), aad.as_bytes(), &mut buf[HEAD..])
            .expect("AES-GCM encryption does not fail for in-memory data");
        buf.extend_from_slice(&tag);
        buf
    }

    #[cfg(test)]
    pub fn open_bytes(&self, aad: &str, stored: &[u8]) -> Result<Vec<u8>> {
        self.open_bytes_owned(aad, stored.to_vec())
    }

    /// Opens bytes sealed by `seal_bytes_owned`, in `stored`'s own memory.
    /// Bytes without the magic are a plain file from before encryption and
    /// come back unchanged.
    pub fn open_bytes_owned(&self, aad: &str, mut stored: Vec<u8>) -> Result<Vec<u8>> {
        const HEAD: usize = BYTES_MAGIC.len() + NONCE_LEN;
        if !is_sealed_bytes(&stored) {
            return Ok(stored);
        }
        if stored.len() < HEAD + TAG_LEN {
            bail!("encrypted data is too short");
        }
        let body_end = stored.len() - TAG_LEN;
        let tag = Tag::clone_from_slice(&stored[body_end..]);
        let nonce = Nonce::clone_from_slice(&stored[BYTES_MAGIC.len()..HEAD]);
        self.cipher()
            .decrypt_in_place_detached(&nonce, aad.as_bytes(), &mut stored[HEAD..body_end], &tag)
            .map_err(|_| anyhow!("encrypted data can't be unlocked (wrong key or damaged)"))?;
        stored.truncate(body_end);
        stored.drain(..HEAD);
        Ok(stored)
    }
}

/// A vault with a fresh random key, for tests in this and other modules.
#[cfg(test)]
pub fn test_vault() -> Vault {
    let mut key = Zeroizing::new([0u8; 32]);
    getrandom::getrandom(key.as_mut()).unwrap();
    Vault { key }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// This OS's protection, except on macOS, where tests must not touch the
    /// real Keychain: there a stand-in Keychain that always holds one key.
    fn protection() -> Box<dyn KeyProtection> {
        #[cfg(target_os = "macos")]
        {
            Box::new(crate::qt::keywrap::Wrapped(
                crate::qt::keywrap::test_support::FixedKeychain,
            ))
        }
        #[cfg(not(target_os = "macos"))]
        {
            platform_protection()
        }
    }

    fn open_or_create(p: &Path, has_sealed_data: bool) -> (Option<Vault>, VaultOutcome) {
        open_or_create_with(p, has_sealed_data, protection().as_ref())
    }

    #[test]
    fn text_round_trips() {
        let v = test_vault();
        let s = v.seal_text("transcription_text:a.wav", "hello");
        assert!(is_sealed_text(&s));
        assert_eq!(
            v.open_text("transcription_text:a.wav", &s).unwrap(),
            "hello"
        );
    }

    #[test]
    fn empty_text_stays_empty() {
        assert_eq!(test_vault().seal_text("f", ""), "");
    }

    #[test]
    fn long_text_round_trips() {
        let v = test_vault();
        let t = "word ".repeat(25_000);
        assert_eq!(v.open_text("f", &v.seal_text("f", &t)).unwrap(), t);
    }

    #[test]
    fn plaintext_passes_through() {
        assert_eq!(
            test_vault().open_text("f", "plain words").unwrap(),
            "plain words"
        );
        assert_eq!(
            test_vault().open_bytes("f", b"RIFF....").unwrap(),
            b"RIFF...."
        );
    }

    #[test]
    fn tampered_text_fails() {
        let v = test_vault();
        // Change one base64 data character (not the possible '=' padding).
        let mut bytes = v.seal_text("f", "hello").into_bytes();
        let i = bytes.len() - 2;
        bytes[i] = if bytes[i] == b'A' { b'B' } else { b'A' };
        let s = String::from_utf8(bytes).unwrap();
        assert!(v.open_text("f", &s).is_err());
    }

    #[test]
    fn wrong_aad_fails() {
        let v = test_vault();
        let s = v.seal_text("transcription_text:a.wav", "hi");
        assert!(v.open_text("transcription_text:b.wav", &s).is_err());
    }

    #[test]
    fn bytes_round_trip_and_tamper() {
        let v = test_vault();
        let mut b = v.seal_bytes("a.wav", b"RIFFdata");
        assert!(is_sealed_bytes(&b));
        assert_eq!(v.open_bytes("a.wav", &b).unwrap(), b"RIFFdata");
        let n = b.len() - 1;
        b[n] ^= 1;
        assert!(v.open_bytes("a.wav", &b).is_err());
    }

    #[test]
    fn truncated_sealed_bytes_fail_cleanly() {
        let v = test_vault();
        let b = v.seal_bytes("a.wav", b"RIFFdata");
        assert!(v.open_bytes("a.wav", &b[..10]).is_err());
    }

    #[test]
    fn creates_then_reopens_same_key() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let (a, o1) = open_or_create(&p, false);
        assert!(matches!(o1, VaultOutcome::Created));
        let s = a.unwrap().seal_text("f", "x");
        let (b, o2) = open_or_create(&p, false);
        assert!(matches!(o2, VaultOutcome::Opened));
        assert_eq!(b.unwrap().open_text("f", &s).unwrap(), "x");
    }

    /// The files in `dir` whose names start with `vault.key.unusable-`.
    fn set_aside_files(dir: &Path) -> Vec<Vec<u8>> {
        std::fs::read_dir(dir)
            .unwrap()
            .flatten()
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("vault.key.unusable-")
            })
            .map(|e| std::fs::read(e.path()).unwrap())
            .collect()
    }

    #[test]
    fn unusable_key_is_kept_aside_and_replaced() {
        // Right header, but not a key this login can unwrap.
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        std::fs::write(&p, b"QTVK\x01garbage").unwrap();
        let (v, o) = open_or_create(&p, true);
        assert!(
            matches!(o, VaultOutcome::CreatedOverUnreadableData),
            "{o:?}"
        );
        assert_eq!(set_aside_files(d.path()), vec![b"QTVK\x01garbage".to_vec()]);
        // The new key works and is what vault.key now holds.
        let s = v.unwrap().seal_text("f", "x");
        let (again, o2) = open_or_create(&p, true);
        assert!(matches!(o2, VaultOutcome::Opened));
        assert_eq!(again.unwrap().open_text("f", &s).unwrap(), "x");
    }

    #[test]
    fn damaged_header_with_no_data_starts_fresh() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        std::fs::write(&p, b"").unwrap();
        let (v, o) = open_or_create(&p, false);
        assert!(v.is_some());
        assert!(matches!(o, VaultOutcome::Created), "{o:?}");
        assert_eq!(set_aside_files(d.path()), vec![Vec::<u8>::new()]);
    }

    #[test]
    fn unreadable_key_locks_and_is_left_alone() {
        // A folder where the file should be: it exists but can't be read.
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        std::fs::create_dir(&p).unwrap();
        let (v, o) = open_or_create(&p, true);
        assert!(v.is_none());
        assert!(matches!(o, VaultOutcome::Locked(_)), "{o:?}");
        assert!(p.is_dir());
        assert!(set_aside_files(d.path()).is_empty());
    }

    #[test]
    fn create_never_replaces_an_existing_key() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        std::fs::write(&p, b"existing").unwrap();
        assert!(create_key(&p, protection().as_ref()).is_err());
        assert_eq!(std::fs::read(&p).unwrap(), b"existing");
        assert!(!p.with_extension("key.tmp").exists());
    }

    #[test]
    fn owned_and_borrowed_bytes_agree() {
        let v = test_vault();
        let wav = vec![7u8; 10_000];
        let sealed = v.seal_bytes_owned("a.wav", wav.clone());
        assert!(is_sealed_bytes(&sealed));
        assert_eq!(sealed.len(), wav.len() + 4 + NONCE_LEN + TAG_LEN);
        assert_eq!(v.open_bytes("a.wav", &sealed).unwrap(), wav);
        assert_eq!(v.open_bytes_owned("a.wav", sealed.clone()).unwrap(), wav);
        assert!(v.open_bytes_owned("b.wav", sealed).is_err());
        assert_eq!(
            v.open_bytes_owned("a.wav", b"RIFF".to_vec()).unwrap(),
            b"RIFF"
        );
    }

    #[test]
    fn missing_key_with_sealed_data_reports_it() {
        let d = tempfile::tempdir().unwrap();
        let (v, o) = open_or_create(&d.path().join("vault.key"), true);
        assert!(v.is_some());
        assert!(matches!(o, VaultOutcome::CreatedOverUnreadableData));
    }
}
