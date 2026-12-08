//! The privacy receipt: a local record of every time Quiet Type itself used the
//! internet: downloading a speech model the user chose, and checking GitHub for a
//! new version (unless the user turned update checks off).
//! What you say, the text and your history are never sent, so they never appear here.

use anyhow::Result;
use log::warn;
use rusqlite::{params, Connection};
use serde::Serialize;

/// One use of the internet.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Entry {
    pub at: String,
    pub host: String,
    pub purpose: String,
    pub detail: String,
}

/// Records one use of the internet. Never fails the caller: if the database is
/// unavailable the event is still written to the log file.
pub fn record(host: &str, purpose: &str, detail: &str) {
    match super::db::with(|c| insert(c, host, purpose, detail)) {
        Some(Ok(())) => {}
        Some(Err(e)) => warn!("privacy log: could not record {host}: {e}"),
        None => warn!("privacy log: database not open; {purpose} via {host} ({detail})"),
    }
}

/// The most recent entries, newest first.
pub fn recent(limit: usize) -> Vec<Entry> {
    super::db::with(|c| list(c, limit))
        .and_then(|r| r.ok())
        .unwrap_or_default()
}

/// The host part of a URL ("https://huggingface.co/x" -> "huggingface.co").
pub fn host_of(url: &str) -> String {
    let rest = url.split("://").nth(1).unwrap_or(url);
    rest.split(['/', ':', '?', '#'])
        .next()
        .unwrap_or("")
        .to_string()
}

fn insert(c: &Connection, host: &str, purpose: &str, detail: &str) -> Result<()> {
    c.execute(
        "INSERT INTO privacy_log (host, purpose, detail) VALUES (?1, ?2, ?3)",
        params![host, purpose, detail],
    )?;
    Ok(())
}

fn list(c: &Connection, limit: usize) -> Result<Vec<Entry>> {
    let mut stmt =
        c.prepare("SELECT at, host, purpose, detail FROM privacy_log ORDER BY id DESC LIMIT ?1")?;
    let rows = stmt.query_map([limit as i64], |r| {
        Ok(Entry {
            at: r.get(0)?,
            host: r.get(1)?,
            purpose: r.get(2)?,
            detail: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_and_lists_newest_first() {
        let mut c = Connection::open_in_memory().unwrap();
        crate::qt::db::migrate(&mut c).unwrap();
        insert(&c, "huggingface.co", "model download", "whisper-small").unwrap();
        insert(&c, "huggingface.co", "model download", "parakeet").unwrap();
        let got = list(&c, 10).unwrap();
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].detail, "parakeet");
        assert_eq!(got[1].host, "huggingface.co");
    }

    #[test]
    fn host_of_handles_paths_ports_and_bare_hosts() {
        assert_eq!(
            host_of("https://huggingface.co/ggerganov/x.bin"),
            "huggingface.co"
        );
        assert_eq!(host_of("http://localhost:8080/v1"), "localhost");
        assert_eq!(host_of("huggingface.co"), "huggingface.co");
    }
}
