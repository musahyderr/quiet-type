//! Quiet Type's own code, kept apart from the upstream Handy engine so upstream
//! fixes can still be merged. Layers, top to bottom:
//!
//! - commands (Tauri calls from the interface) stay thin and live with the rest
//!   of the app's commands;
//! - services here (`models`, `privacy_log`) hold the logic;
//! - storage (`db`) owns the local database file, `quiettype.db`.
//!
//! - `vault` holds the local encryption key (locked to the Windows login, or
//!   to the macOS login Keychain through `keywrap`) and
//!   seals history text and recordings; `playback` serves recordings to the
//!   window decrypted in memory.
//!
//! Everything stays on this computer. History is still kept by the upstream
//! history manager in `history.db`; new Quiet Type data goes in `quiettype.db`.

pub mod db;
pub mod encrypt_migration;
pub mod history_seal;
#[cfg(any(target_os = "macos", test))]
pub mod keywrap;
pub mod models;
pub mod playback;
pub mod privacy_log;
pub mod recordings;
pub mod vault;
