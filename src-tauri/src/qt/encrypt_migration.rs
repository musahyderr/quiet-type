//! Encrypting history saved before encryption existed, and the startup check
//! for whether any encrypted data is already on disk.

use std::fs;
use std::io::Read;
use std::path::Path;

use anyhow::Result;
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};

use crate::qt::history_seal::{aad, SEALED_FIELDS};
use crate::qt::vault::Vault;

/// True if this folder already holds encrypted history or recordings. Used at
/// startup to tell "first run" apart from "the key file went missing".
pub fn has_sealed_data(app_data_dir: &Path) -> bool {
    sealed_recording_exists(&app_data_dir.join("recordings"))
        || sealed_row_exists(&app_data_dir.join("history.db"))
}

fn sealed_recording_exists(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|e| {
        let mut magic = [0u8; 4];
        fs::File::open(e.path())
            .and_then(|mut f| f.read_exact(&mut magic))
            .is_ok()
            && crate::qt::vault::is_sealed_bytes(&magic)
    })
}

fn sealed_row_exists(db: &Path) -> bool {
    if !db.exists() {
        return false;
    }
    let Ok(conn) = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY) else {
        return false;
    };
    // substr, not LIKE: LIKE ignores case and the prefix is exact.
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM transcription_history
            WHERE substr(transcription_text, 1, 5) = 'qte1:'
               OR substr(title, 1, 5) = 'qte1:')",
        [],
        |row| row.get::<_, bool>(0),
    )
    .unwrap_or(false)
}

/// What one run of the migration did.
#[derive(Debug, Default)]
pub struct MigrationReport {
    pub rows_sealed: usize,
    pub files_sealed: usize,
    /// Rows or files that could not be sealed this time (retried next start).
    pub failures: usize,
    /// Nothing plain is left and the clean-up succeeded: the caller records
    /// it with `mark_done` so it never runs again.
    pub completed: bool,
}

const DONE_KEY: &str = "encryption_migration";
const BATCH: usize = 200;

/// True once a migration has completed (`meta` is `quiettype.db`).
pub fn is_done(meta: &Connection) -> Result<bool> {
    let done: Option<String> = meta
        .query_row(
            "SELECT value FROM meta WHERE key = ?1",
            params![DONE_KEY],
            |r| r.get(0),
        )
        .optional()?;
    Ok(done.as_deref() == Some("done"))
}

/// Records that the migration completed, so later starts skip it.
pub fn mark_done(meta: &Connection) -> Result<()> {
    meta.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES (?1, 'done')",
        params![DONE_KEY],
    )?;
    Ok(())
}

/// Encrypts history and recordings left plain by older versions, then wipes
/// the plain leftovers from `history.db` (checkpoint + VACUUM). Safe to stop
/// halfway and to run again: already-sealed values are skipped.
pub fn run(v: &Vault, app_data_dir: &Path) -> Result<MigrationReport> {
    let mut report = MigrationReport::default();
    let db_path = app_data_dir.join("history.db");
    let mut cleaned = true;
    if db_path.exists() {
        let mut conn = Connection::open(&db_path)?;
        seal_rows(v, &mut conn, &mut report)?;
        // Old plain values can linger in the journal and in free pages.
        let checkpoint = conn
            .query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |_| Ok(()))
            .or_else(|e| match e {
                // Not in WAL mode: nothing to checkpoint.
                rusqlite::Error::QueryReturnedNoRows => Ok(()),
                e => Err(e),
            });
        let vacuum = conn.execute_batch("VACUUM");
        if let Err(e) = checkpoint.and(vacuum) {
            log::warn!("history.db clean-up after encryption failed: {e}");
            cleaned = false;
        }
    }
    seal_recordings(v, &app_data_dir.join("recordings"), &mut report);

    report.completed = report.failures == 0 && cleaned;
    log::info!(
        "encryption migration: {} rows, {} recordings sealed, {} failed, completed: {}",
        report.rows_sealed,
        report.files_sealed,
        report.failures,
        report.completed
    );
    Ok(report)
}

fn is_plain(value: &Option<String>) -> bool {
    value
        .as_deref()
        .is_some_and(|t| !t.is_empty() && !crate::qt::vault::is_sealed_text(t))
}

fn seal_rows(v: &Vault, conn: &mut Connection, report: &mut MigrationReport) -> Result<()> {
    let cols = SEALED_FIELDS.join(", ");
    let plain_check = SEALED_FIELDS
        .iter()
        .map(|f| format!("(COALESCE({f}, '') != '' AND substr({f}, 1, 5) != 'qte1:')"))
        .collect::<Vec<_>>()
        .join(" OR ");
    let rows: Vec<(i64, String, Vec<Option<String>>)> = {
        let mut stmt = conn.prepare(&format!(
            "SELECT id, file_name, {cols} FROM transcription_history WHERE {plain_check}"
        ))?;
        let mapped = stmt.query_map([], |r| {
            let fields = (0..SEALED_FIELDS.len())
                .map(|i| r.get::<_, Option<String>>(i + 2))
                .collect::<rusqlite::Result<Vec<_>>>()?;
            Ok((r.get(0)?, r.get(1)?, fields))
        })?;
        mapped.collect::<rusqlite::Result<_>>()?
    };

    let set = SEALED_FIELDS
        .iter()
        .enumerate()
        .map(|(i, f)| format!("{f} = ?{}", i + 1))
        .collect::<Vec<_>>()
        .join(", ");
    // Only if the row still holds what was read: an entry retried meanwhile
    // already has new, sealed text that must not be put back to the old.
    let n = SEALED_FIELDS.len();
    let unchanged = SEALED_FIELDS
        .iter()
        .enumerate()
        .map(|(i, f)| format!("{f} IS ?{}", n + 2 + i))
        .collect::<Vec<_>>()
        .join(" AND ");
    let update = format!(
        "UPDATE transcription_history SET {set} WHERE id = ?{} AND {unchanged}",
        n + 1
    );
    for batch in rows.chunks(BATCH) {
        let tx = conn.transaction()?;
        for (id, file_name, fields) in batch {
            let sealed: Vec<Option<String>> = SEALED_FIELDS
                .iter()
                .zip(fields)
                .map(|(field, value)| {
                    if is_plain(value) {
                        value
                            .as_deref()
                            .map(|t| v.seal_text(&aad(field, file_name), t))
                    } else {
                        value.clone()
                    }
                })
                .collect();
            let mut values: Vec<&dyn rusqlite::ToSql> =
                sealed.iter().map(|s| s as &dyn rusqlite::ToSql).collect();
            values.push(id);
            values.extend(fields.iter().map(|f| f as &dyn rusqlite::ToSql));
            match tx.execute(&update, values.as_slice()) {
                Ok(1) => report.rows_sealed += 1,
                // Changed or deleted meanwhile: look again next start.
                Ok(_) => report.failures += 1,
                Err(e) => {
                    log::warn!("could not encrypt history entry {id}: {e}");
                    report.failures += 1;
                }
            }
        }
        tx.commit()?;
    }
    Ok(())
}

fn seal_recordings(v: &Vault, dir: &Path, report: &mut MigrationReport) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for path in entries.flatten().map(|e| e.path()) {
        // `.partial`: half-written files older versions could leave after a
        // crash. (`.tmp` files are this version's own, already sealed, writes.)
        if !matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("wav" | "partial")
        ) {
            continue;
        }
        let mut magic = [0u8; 4];
        let sealed = fs::File::open(&path)
            .and_then(|mut f| f.read_exact(&mut magic))
            .is_ok()
            && crate::qt::vault::is_sealed_bytes(&magic);
        if sealed {
            continue;
        }
        match crate::qt::recordings::seal_file_in_place_with(v, &path) {
            Ok(()) => report.files_sealed += 1,
            Err(e) => {
                log::warn!("could not encrypt {:?}: {e:#}", path.file_name());
                report.failures += 1;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::qt::vault::test_vault;

    fn history_db(dir: &Path) -> Connection {
        let conn = Connection::open(dir.join("history.db")).unwrap();
        conn.execute_batch(
            "CREATE TABLE transcription_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_name TEXT NOT NULL,
                timestamp INTEGER NOT NULL,
                saved BOOLEAN NOT NULL DEFAULT 0,
                title TEXT NOT NULL,
                transcription_text TEXT NOT NULL,
                post_processed_text TEXT,
                post_process_prompt TEXT,
                post_process_requested BOOLEAN NOT NULL DEFAULT 0,
                source_name TEXT,
                language TEXT,
                language_source TEXT
            );",
        )
        .unwrap();
        conn
    }

    const MARKER: &str = "PLAINTEXT-MARKER-7731";

    /// A folder as an older version left it: plain rows and plain WAVs.
    fn old_folder() -> (tempfile::TempDir, Connection) {
        let d = tempfile::tempdir().unwrap();
        let conn = history_db(d.path());
        let rec = d.path().join("recordings");
        fs::create_dir_all(&rec).unwrap();
        for (i, name) in ["handy-1.wav", "handy-file-2.wav"].iter().enumerate() {
            conn.execute(
                "INSERT INTO transcription_history
                    (file_name, timestamp, title, transcription_text, post_processed_text, source_name)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                rusqlite::params![
                    name,
                    i as i64,
                    format!("{MARKER} title"),
                    format!("{MARKER} said {i}"),
                    if i == 0 { Some(format!("{MARKER} polished")) } else { None },
                    if i == 1 { Some(format!("{MARKER}.m4a")) } else { None },
                ],
            )
            .unwrap();
            crate::audio_toolkit::save_wav_file(rec.join(name), &[0.25; 64]).unwrap();
        }
        let meta = crate::qt::db::open(&d.path().join("quiettype.db")).unwrap();
        (d, meta)
    }

    fn folder_contains(dir: &Path, needle: &[u8]) -> Vec<String> {
        let mut hits = vec![];
        for e in walk(dir) {
            let bytes = fs::read(&e).unwrap_or_default();
            if bytes.windows(needle.len()).any(|w| w == needle) {
                hits.push(e.display().to_string());
            }
        }
        hits
    }

    fn walk(dir: &Path) -> Vec<std::path::PathBuf> {
        let mut out = vec![];
        for e in fs::read_dir(dir).unwrap().flatten() {
            let p = e.path();
            if p.is_dir() {
                out.extend(walk(&p));
            } else {
                out.push(p);
            }
        }
        out
    }

    #[test]
    fn migration_leaves_no_plaintext_anywhere() {
        let (d, _meta) = old_folder();
        let v = test_vault();
        let report = run(&v, d.path()).unwrap();
        assert!(report.completed, "{report:?}");
        assert_eq!(report.rows_sealed, 2);
        assert_eq!(report.files_sealed, 2);
        assert_eq!(report.failures, 0);
        // Every file in the folder, including history.db-wal/-journal if any.
        assert_eq!(
            folder_contains(d.path(), MARKER.as_bytes()),
            Vec::<String>::new()
        );
        for e in walk(&d.path().join("recordings")) {
            assert!(crate::qt::vault::is_sealed_bytes(&fs::read(&e).unwrap()));
        }
        // And it all still opens.
        let conn = Connection::open(d.path().join("history.db")).unwrap();
        let (file, text): (String, String) = conn
            .query_row(
                "SELECT file_name, transcription_text FROM transcription_history WHERE timestamp = 0",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            v.open_text(
                &crate::qt::history_seal::aad("transcription_text", &file),
                &text
            )
            .unwrap(),
            format!("{MARKER} said 0")
        );
    }

    #[test]
    fn migration_resumes_without_double_encryption() {
        let (d, _meta) = old_folder();
        let v = test_vault();
        // Half done: one file and one field already sealed by an interrupted run.
        crate::qt::recordings::seal_file_in_place_with(
            &v,
            &d.path().join("recordings/handy-1.wav"),
        )
        .unwrap();
        let conn = Connection::open(d.path().join("history.db")).unwrap();
        conn.execute(
            "UPDATE transcription_history SET transcription_text = ?1 WHERE file_name = 'handy-1.wav'",
            [v.seal_text("transcription_text:handy-1.wav", &format!("{MARKER} said 0"))],
        )
        .unwrap();
        drop(conn);

        let report = run(&v, d.path()).unwrap();
        assert!(report.completed);
        assert_eq!(report.files_sealed, 1);
        let conn = Connection::open(d.path().join("history.db")).unwrap();
        let text: String = conn
            .query_row(
                "SELECT transcription_text FROM transcription_history WHERE file_name = 'handy-1.wav'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        // Opens to the original on the first try: not sealed twice.
        assert_eq!(
            v.open_text("transcription_text:handy-1.wav", &text)
                .unwrap(),
            format!("{MARKER} said 0")
        );
        let samples = crate::qt::recordings::read_sealed_wav_samples_with(
            Some(&v),
            &d.path().join("recordings/handy-1.wav"),
        )
        .unwrap();
        assert_eq!(samples.len(), 64);
    }

    #[test]
    fn done_flag_round_trips_and_rerun_does_nothing() {
        let (d, meta) = old_folder();
        let v = test_vault();
        assert!(!is_done(&meta).unwrap());
        assert!(run(&v, d.path()).unwrap().completed);
        mark_done(&meta).unwrap();
        assert!(is_done(&meta).unwrap());
        let again = run(&v, d.path()).unwrap();
        assert!(again.completed);
        assert_eq!((again.rows_sealed, again.files_sealed), (0, 0));
    }

    #[test]
    fn leftover_partial_files_are_sealed() {
        let (d, _meta) = old_folder();
        let p = d.path().join("recordings/handy-9.wav.partial");
        crate::audio_toolkit::save_wav_file(&p, &[0.5; 32]).unwrap();
        let report = run(&test_vault(), d.path()).unwrap();
        assert!(report.completed);
        assert!(crate::qt::vault::is_sealed_bytes(&fs::read(&p).unwrap()));
    }

    #[test]
    fn fresh_install_completes_with_nothing_to_do() {
        let d = tempfile::tempdir().unwrap();
        let report = run(&test_vault(), d.path()).unwrap();
        assert!(report.completed);
        assert_eq!((report.rows_sealed, report.files_sealed), (0, 0));
    }

    #[test]
    fn has_sealed_data_detects_both_kinds() {
        let d = tempfile::tempdir().unwrap();
        assert!(!has_sealed_data(d.path()));

        let rec = d.path().join("recordings");
        fs::create_dir_all(&rec).unwrap();
        crate::audio_toolkit::save_wav_file(rec.join("old.wav"), &[0.1]).unwrap();
        assert!(!has_sealed_data(d.path()), "a plain WAV is not sealed data");

        let v = test_vault();
        crate::qt::recordings::save_sealed_wav_with(Some(&v), &rec.join("new.wav"), &[0.1])
            .unwrap();
        assert!(has_sealed_data(d.path()));

        let d2 = tempfile::tempdir().unwrap();
        let conn = history_db(d2.path());
        conn.execute(
            "INSERT INTO transcription_history (file_name, timestamp, title, transcription_text)
             VALUES ('a.wav', 1, 'plain', 'plain')",
            [],
        )
        .unwrap();
        assert!(!has_sealed_data(d2.path()));
        conn.execute(
            "INSERT INTO transcription_history (file_name, timestamp, title, transcription_text)
             VALUES ('b.wav', 2, 't', ?1)",
            [v.seal_text("transcription_text:b.wav", "secret")],
        )
        .unwrap();
        assert!(has_sealed_data(d2.path()));
    }
}
