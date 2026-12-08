//! macOS protection for `vault.key`: the history key is wrapped (AES-256-GCM)
//! by a second random key that lives only in the user's login Keychain.
//!
//! The Keychain is reached through the small `SecretStore` trait so the logic
//! can be tested on every OS with a stand-in; only `LoginKeychain` talks to
//! macOS.
//!
//! Failing closed: if the Keychain refuses (the user clicked Deny, it is
//! locked, or no prompt can be shown), the vault stays locked for the session
//! and `vault.key` is left as it is. Only a wrapping key that is truly gone
//! (or one that doesn't fit, as when the file was copied from another Mac)
//! makes the file unusable, which sets it aside as on Windows.
//!
//! File versions read here: 1 = the raw key (what Mac builds wrote before),
//! upgraded to 2 by the vault on open; 2 = nonce 12 ‖ wrapped key ‖ tag.

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use anyhow::{anyhow, bail, Result};
use zeroize::Zeroizing;

use crate::qt::vault::{KeyError, KeyProtection};

/// `vault.key` version holding the raw key (older Mac builds).
pub const RAW_VERSION: u8 = 1;
/// `vault.key` version holding the Keychain-wrapped key.
pub const WRAPPED_VERSION: u8 = 2;

const NONCE_LEN: usize = 12;
const TAG_LEN: usize = 16;
/// Ties a wrapped blob to its purpose, so it can't be passed off as other data.
const AAD: &[u8] = b"quiet-type vault.key v2";

/// Why the Keychain didn't hand over the wrapping key.
#[derive(Debug)]
pub enum StoreError {
    /// There is no wrapping key in the Keychain.
    NotFound,
    /// The Keychain said no or couldn't be asked (denied, locked, no UI).
    Refused(String),
}

/// Where the wrapping key is kept.
pub trait SecretStore {
    fn get(&self) -> Result<Zeroizing<Vec<u8>>, StoreError>;
    /// Stores a new wrapping key. Called only after `get` said `NotFound`.
    fn add(&self, secret: &[u8]) -> Result<(), StoreError>;
}

/// The key protection for macOS, over a `SecretStore`.
pub struct Wrapped<S>(pub S);

impl<S: SecretStore> Wrapped<S> {
    /// The wrapping key, made and stored on first use. A key that was stored
    /// but can't be read back counts as a refusal: nothing is written that the
    /// next start couldn't unlock.
    fn wrapping_key_for_writing(&self) -> Result<Zeroizing<Vec<u8>>> {
        match self.0.get() {
            Ok(k) => return checked(k),
            Err(StoreError::Refused(e)) => bail!("the Keychain refused: {e}"),
            Err(StoreError::NotFound) => {}
        }
        let mut fresh = Zeroizing::new(vec![0u8; 32]);
        getrandom::getrandom(fresh.as_mut_slice()).map_err(|e| anyhow!("no OS randomness: {e}"))?;
        self.0
            .add(&fresh)
            .map_err(|e| anyhow!("the Keychain refused to store the key: {e:?}"))?;
        match self.0.get() {
            Ok(k) if k.as_slice() == fresh.as_slice() => Ok(k),
            Ok(_) => bail!("the Keychain returned a different key than was stored"),
            Err(e) => bail!("the Keychain can't read back the stored key: {e:?}"),
        }
    }
}

fn checked(k: Zeroizing<Vec<u8>>) -> Result<Zeroizing<Vec<u8>>> {
    if k.len() != 32 {
        bail!("the Keychain entry holds a key of the wrong size");
    }
    Ok(k)
}

impl<S: SecretStore> KeyProtection for Wrapped<S> {
    fn version(&self) -> u8 {
        WRAPPED_VERSION
    }

    fn protect(&self, plain: &[u8]) -> Result<Vec<u8>> {
        let wrap = self.wrapping_key_for_writing()?;
        let mut nonce = [0u8; NONCE_LEN];
        getrandom::getrandom(&mut nonce).map_err(|e| anyhow!("no OS randomness: {e}"))?;
        let ct = Aes256Gcm::new_from_slice(&wrap)
            .expect("32-byte key")
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: plain,
                    aad: AAD,
                },
            )
            .map_err(|_| anyhow!("wrapping the key failed"))?;
        let mut out = Vec::with_capacity(NONCE_LEN + ct.len());
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&ct);
        Ok(out)
    }

    fn unprotect(&self, version: u8, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, KeyError> {
        match version {
            RAW_VERSION => return Ok(Zeroizing::new(blob.to_vec())),
            WRAPPED_VERSION => {}
            _ => {
                return Err(KeyError::Unusable(anyhow!(
                    "vault.key is damaged or from an unknown version"
                )))
            }
        }
        let wrap = match self.0.get() {
            Ok(k) => checked(k).map_err(KeyError::Unusable)?,
            Err(StoreError::NotFound) => {
                return Err(KeyError::Unusable(anyhow!(
                    "the key that unlocks vault.key is not in this Mac's Keychain"
                )))
            }
            Err(StoreError::Refused(e)) => {
                return Err(KeyError::Unreadable(anyhow!("the Keychain refused: {e}")))
            }
        };
        if blob.len() < NONCE_LEN + TAG_LEN {
            return Err(KeyError::Unusable(anyhow!("vault.key is damaged")));
        }
        let (nonce, ct) = blob.split_at(NONCE_LEN);
        Aes256Gcm::new_from_slice(&wrap)
            .expect("32-byte key")
            .decrypt(Nonce::from_slice(nonce), Payload { msg: ct, aad: AAD })
            .map(Zeroizing::new)
            .map_err(|_| {
                KeyError::Unusable(anyhow!(
                    "vault.key doesn't match the key in this Mac's Keychain"
                ))
            })
    }
}

/// The user's login Keychain, one generic-password entry.
#[cfg(target_os = "macos")]
pub struct LoginKeychain;

#[cfg(target_os = "macos")]
impl LoginKeychain {
    /// Shown by macOS in Keychain Access and in its "wants to use" prompt.
    const SERVICE: &'static str = "Quiet Type";
    const ACCOUNT: &'static str = "history encryption key";
}

#[cfg(target_os = "macos")]
fn store_error(e: security_framework::base::Error) -> StoreError {
    /// errSecItemNotFound
    const NOT_FOUND: i32 = -25300;
    if e.code() == NOT_FOUND {
        StoreError::NotFound
    } else {
        StoreError::Refused(format!("{e} (code {})", e.code()))
    }
}

#[cfg(target_os = "macos")]
impl SecretStore for LoginKeychain {
    fn get(&self) -> Result<Zeroizing<Vec<u8>>, StoreError> {
        use security_framework::passwords::{generic_password, PasswordOptions};
        generic_password(PasswordOptions::new_generic_password(
            Self::SERVICE,
            Self::ACCOUNT,
        ))
        .map(Zeroizing::new)
        .map_err(store_error)
    }

    fn add(&self, secret: &[u8]) -> Result<(), StoreError> {
        security_framework::passwords::set_generic_password(Self::SERVICE, Self::ACCOUNT, secret)
            .map_err(store_error)
    }
}

/// Stand-in Keychains for tests on every OS.
#[cfg(test)]
pub mod test_support {
    use super::*;
    use std::sync::Mutex;

    /// Always holds the same key; for macOS tests that only need "a Keychain".
    #[cfg(target_os = "macos")]
    pub struct FixedKeychain;

    #[cfg(target_os = "macos")]
    impl SecretStore for FixedKeychain {
        fn get(&self) -> Result<Zeroizing<Vec<u8>>, StoreError> {
            Ok(Zeroizing::new(vec![7u8; 32]))
        }
        fn add(&self, _: &[u8]) -> Result<(), StoreError> {
            Ok(())
        }
    }

    /// A Keychain whose contents and refusals a test controls.
    #[derive(Default)]
    pub struct FakeKeychain {
        pub secret: Mutex<Option<Vec<u8>>>,
        pub refuse_get: Mutex<bool>,
        pub refuse_add: Mutex<bool>,
        /// `add` reports success but keeps nothing.
        pub lose_on_add: Mutex<bool>,
    }

    impl SecretStore for FakeKeychain {
        fn get(&self) -> Result<Zeroizing<Vec<u8>>, StoreError> {
            if *self.refuse_get.lock().unwrap() {
                return Err(StoreError::Refused("user denied".into()));
            }
            self.secret
                .lock()
                .unwrap()
                .clone()
                .map(Zeroizing::new)
                .ok_or(StoreError::NotFound)
        }
        fn add(&self, secret: &[u8]) -> Result<(), StoreError> {
            if *self.refuse_add.lock().unwrap() {
                return Err(StoreError::Refused("user denied".into()));
            }
            if !*self.lose_on_add.lock().unwrap() {
                *self.secret.lock().unwrap() = Some(secret.to_vec());
            }
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::FakeKeychain;
    use super::*;
    use crate::qt::vault::{open_or_create_with, VaultOutcome};
    use std::path::Path;

    fn set(flag: &std::sync::Mutex<bool>, v: bool) {
        *flag.lock().unwrap() = v;
    }

    fn files_starting(dir: &Path, prefix: &str) -> usize {
        std::fs::read_dir(dir)
            .unwrap()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with(prefix))
            .count()
    }

    #[test]
    fn creates_wrapped_key_and_reopens() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let w = Wrapped(FakeKeychain::default());
        let (a, o) = open_or_create_with(&p, false, &w);
        assert!(matches!(o, VaultOutcome::Created), "{o:?}");
        assert_eq!(std::fs::read(&p).unwrap()[4], WRAPPED_VERSION);
        assert!(w.0.secret.lock().unwrap().is_some());
        let s = a.unwrap().seal_text("f", "x");
        let (b, o2) = open_or_create_with(&p, false, &w);
        assert!(matches!(o2, VaultOutcome::Opened), "{o2:?}");
        assert_eq!(b.unwrap().open_text("f", &s).unwrap(), "x");
    }

    #[test]
    fn raw_key_file_is_upgraded_and_key_kept() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let key = [42u8; 32];
        let mut old = b"QTVK\x01".to_vec();
        old.extend_from_slice(&key);
        std::fs::write(&p, &old).unwrap();
        let w = Wrapped(FakeKeychain::default());

        let (v, o) = open_or_create_with(&p, true, &w);
        assert!(matches!(o, VaultOutcome::Opened), "{o:?}");
        let sealed = v.unwrap().seal_text("f", "kept");

        let now = std::fs::read(&p).unwrap();
        assert_eq!(now[4], WRAPPED_VERSION);
        assert!(!now.windows(32).any(|w| w == key), "raw key left in file");
        assert!(!p.with_extension("key.tmp").exists());
        // Same key after the upgrade, and the upgraded file reopens.
        let (again, o2) = open_or_create_with(&p, true, &w);
        assert!(matches!(o2, VaultOutcome::Opened), "{o2:?}");
        assert_eq!(again.unwrap().open_text("f", &sealed).unwrap(), "kept");
        assert_eq!(files_starting(d.path(), "vault.key.unusable-"), 0);
    }

    #[test]
    fn upgrade_refused_by_keychain_locks_and_leaves_file() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let mut old = b"QTVK\x01".to_vec();
        old.extend_from_slice(&[1u8; 32]);
        std::fs::write(&p, &old).unwrap();
        let w = Wrapped(FakeKeychain::default());
        set(&w.0.refuse_add, true);
        let (v, o) = open_or_create_with(&p, true, &w);
        assert!(v.is_none());
        assert!(matches!(o, VaultOutcome::Locked(_)), "{o:?}");
        assert_eq!(std::fs::read(&p).unwrap(), old);
        assert!(!p.with_extension("key.tmp").exists());
    }

    #[test]
    fn keychain_refusing_to_read_locks_and_leaves_file() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let w = Wrapped(FakeKeychain::default());
        open_or_create_with(&p, false, &w).0.unwrap();
        let before = std::fs::read(&p).unwrap();
        set(&w.0.refuse_get, true);
        let (v, o) = open_or_create_with(&p, true, &w);
        assert!(v.is_none());
        assert!(matches!(o, VaultOutcome::Locked(_)), "{o:?}");
        assert_eq!(std::fs::read(&p).unwrap(), before);
        assert_eq!(files_starting(d.path(), "vault.key.unusable-"), 0);
    }

    #[test]
    fn missing_wrapping_key_sets_file_aside() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let w = Wrapped(FakeKeychain::default());
        open_or_create_with(&p, false, &w).0.unwrap();
        *w.0.secret.lock().unwrap() = None;
        let (v, o) = open_or_create_with(&p, true, &w);
        assert!(v.is_some());
        assert!(
            matches!(o, VaultOutcome::CreatedOverUnreadableData),
            "{o:?}"
        );
        assert_eq!(files_starting(d.path(), "vault.key.unusable-"), 1);
    }

    #[test]
    fn file_from_another_mac_sets_file_aside() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("vault.key");
        let w = Wrapped(FakeKeychain::default());
        open_or_create_with(&p, false, &w).0.unwrap();
        *w.0.secret.lock().unwrap() = Some(vec![9u8; 32]);
        let (v, o) = open_or_create_with(&p, true, &w);
        assert!(v.is_some());
        assert!(
            matches!(o, VaultOutcome::CreatedOverUnreadableData),
            "{o:?}"
        );
        assert_eq!(files_starting(d.path(), "vault.key.unusable-"), 1);
    }

    #[test]
    fn keychain_refusing_on_first_start_writes_nothing() {
        for lose in [false, true] {
            let d = tempfile::tempdir().unwrap();
            let p = d.path().join("vault.key");
            let w = Wrapped(FakeKeychain::default());
            if lose {
                // Stored "successfully" but can't be read back.
                set(&w.0.lose_on_add, true);
            } else {
                set(&w.0.refuse_add, true);
            }
            let (v, o) = open_or_create_with(&p, false, &w);
            assert!(v.is_none());
            assert!(matches!(o, VaultOutcome::Locked(_)), "{o:?}");
            assert!(!p.exists());
            assert!(!p.with_extension("key.tmp").exists());
        }
    }

    #[test]
    fn unknown_version_and_short_blob_are_unusable() {
        let w = Wrapped(FakeKeychain::default());
        assert!(matches!(w.unprotect(9, b"x"), Err(KeyError::Unusable(_))));
        w.protect(&[0u8; 32]).unwrap(); // makes the wrapping key
        assert!(matches!(
            w.unprotect(WRAPPED_VERSION, b"short"),
            Err(KeyError::Unusable(_))
        ));
    }
}
