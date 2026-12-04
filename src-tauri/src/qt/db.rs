//! Quiet Type's local database (`quiettype.db` in the app data folder).
//!
//! One SQLite file, upgraded in place by numbered migrations. Add a table by
//! appending a migration to `MIGRATIONS`; never edit or reorder old ones, so every
//! user's file can upgrade from whatever version it is at. Nothing here ever
//! leaves the computer.

use std::path::Path;
use std::sync::Mutex;

use anyhow::{Context, Result};
use once_cell::sync::OnceCell;
use rusqlite::Connection;
use rusqlite_migration::{Migrations, M};

/// Every schema change, oldest first.
const MIGRATIONS: &[M<'static>] = &[
    // 1. Privacy log: each time the app itself uses the internet (today, only
    //    model downloads), with when, where and why. Shown as a privacy receipt.
    M::up(
        "CREATE TABLE privacy_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
            host TEXT NOT NULL,
            purpose TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT ''
        );",
    ),
    // 2. Small settings the app keeps for itself, e.g. whether old history has
    //    been encrypted (`encryption_migration` = `done`).
    M::up("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);"),
];

static DB: OnceCell<Mutex<Connection>> = OnceCell::new();

/// Opens (or creates) the database file and brings it up to the latest schema.
pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path).with_context(|| format!("opening {}", path.display()))?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// Applies any migrations the connection has not seen yet.
pub fn migrate(conn: &mut Connection) -> Result<()> {
    Migrations::from_slice(MIGRATIONS)
        .to_latest(conn)
        .context("upgrading quiettype.db")
}

/// Opens the app's database once at startup. Later calls are ignored.
pub fn init(app_data_dir: &Path) -> Result<()> {
    if DB.get().is_some() {
        return Ok(());
    }
    let conn = open(&app_data_dir.join("quiettype.db"))?;
    let _ = DB.set(Mutex::new(conn));
    Ok(())
}

/// Runs `f` with the shared connection, or returns `None` if the database is
/// not open (for example in tests or if it failed to open at startup).
pub fn with<T>(f: impl FnOnce(&Connection) -> Result<T>) -> Option<Result<T>> {
    let db = DB.get()?;
    let conn = db.lock().unwrap_or_else(|e| e.into_inner());
    Some(f(&conn))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_valid() {
        assert!(Migrations::from_slice(MIGRATIONS).validate().is_ok());
    }

    #[test]
    fn a_new_file_gets_every_table_and_reopens_cleanly() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("quiettype.db");
        drop(open(&path).unwrap());
        let conn = open(&path).unwrap(); // second open: nothing left to apply
        let n: i64 = conn
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE name = 'privacy_log'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(n, 1);
    }
}
