//! Seals and opens the private fields of a history entry (see `vault`).
//!
//! Each field is bound to its own name and the entry's recording file name,
//! so a sealed value can't be moved to another field or row unnoticed.
//! `None` and empty strings are not sealed: "nothing was said" is not private.

use crate::managers::history::HistoryEntry;
use crate::qt::vault::{is_sealed_text, Vault};

/// The columns of `transcription_history` that hold private text.
pub const SEALED_FIELDS: [&str; 5] = [
    "title",
    "transcription_text",
    "post_processed_text",
    "post_process_prompt",
    "source_name",
];

/// Associated data for one field of the entry whose recording is `file_name`.
pub fn aad(field: &str, file_name: &str) -> String {
    format!("{field}:{file_name}")
}

/// A copy of `e` with every private field sealed, ready to store.
pub fn seal_entry(v: &Vault, e: &HistoryEntry) -> HistoryEntry {
    let seal = |field: &str, text: &str| v.seal_text(&aad(field, &e.file_name), text);
    let seal_opt = |field: &str, text: &Option<String>| text.as_deref().map(|t| seal(field, t));
    HistoryEntry {
        title: seal("title", &e.title),
        transcription_text: seal("transcription_text", &e.transcription_text),
        post_processed_text: seal_opt("post_processed_text", &e.post_processed_text),
        post_process_prompt: seal_opt("post_process_prompt", &e.post_process_prompt),
        source_name: seal_opt("source_name", &e.source_name),
        ..e.clone()
    }
}

/// The readable form of a stored entry. Plain (pre-encryption) values pass
/// through. If any sealed field can't be opened (no vault, wrong key, damage,
/// moved row) the entry comes back `locked` with its private fields emptied.
pub fn open_entry(v: Option<&Vault>, mut e: HistoryEntry) -> HistoryEntry {
    let file_name = e.file_name.clone();
    let open = |field: &str, text: &str| -> anyhow::Result<String> {
        if !is_sealed_text(text) {
            return Ok(text.to_string());
        }
        let v = v.ok_or_else(|| anyhow::anyhow!("history is locked"))?;
        v.open_text(&aad(field, &file_name), text)
    };
    let open_opt = |field: &str, text: &Option<String>| -> anyhow::Result<Option<String>> {
        text.as_deref().map(|t| open(field, t)).transpose()
    };
    let opened = (|| -> anyhow::Result<_> {
        Ok((
            open("title", &e.title)?,
            open("transcription_text", &e.transcription_text)?,
            open_opt("post_processed_text", &e.post_processed_text)?,
            open_opt("post_process_prompt", &e.post_process_prompt)?,
            open_opt("source_name", &e.source_name)?,
        ))
    })();
    match opened {
        Ok((title, text, post, prompt, source)) => {
            e.title = title;
            e.transcription_text = text;
            e.post_processed_text = post;
            e.post_process_prompt = prompt;
            e.source_name = source;
        }
        Err(err) => {
            log::warn!("history entry {} can't be unlocked: {err}", e.id);
            e.title = String::new();
            e.transcription_text = String::new();
            e.post_processed_text = None;
            e.post_process_prompt = None;
            e.source_name = None;
            e.locked = true;
        }
    }
    e
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::qt::vault::{is_sealed_text, test_vault};

    fn sample_entry(file_name: &str, text: &str, source: Option<&str>) -> HistoryEntry {
        HistoryEntry {
            id: 1,
            file_name: file_name.into(),
            timestamp: 0,
            saved: false,
            title: "Dec 4, 10:00".into(),
            transcription_text: text.into(),
            post_processed_text: None,
            post_process_prompt: None,
            post_process_requested: false,
            source_name: source.map(Into::into),
            language: None,
            language_source: None,
            locked: false,
        }
    }

    #[test]
    fn seal_then_open_restores_entry() {
        let v = test_vault();
        let e = sample_entry("a.wav", "hello", Some("file.m4a"));
        let s = seal_entry(&v, &e);
        assert!(is_sealed_text(&s.transcription_text));
        assert!(is_sealed_text(s.source_name.as_ref().unwrap()));
        assert!(is_sealed_text(&s.title));
        let o = open_entry(Some(&v), s);
        assert_eq!(o.transcription_text, "hello");
        assert_eq!(o.source_name.as_deref(), Some("file.m4a"));
        assert_eq!(o.title, "Dec 4, 10:00");
        assert!(!o.locked);
    }

    #[test]
    fn none_and_empty_stay_unsealed() {
        let v = test_vault();
        let s = seal_entry(&v, &sample_entry("a.wav", "", None));
        assert_eq!(s.transcription_text, "");
        assert!(s.source_name.is_none());
    }

    #[test]
    fn locked_vault_marks_sealed_entry_locked() {
        let v = test_vault();
        let o = open_entry(None, seal_entry(&v, &sample_entry("a.wav", "secret", None)));
        assert!(o.locked);
        assert_eq!(o.transcription_text, "");
    }

    #[test]
    fn swapped_row_is_locked() {
        let v = test_vault();
        let mut s = seal_entry(&v, &sample_entry("a.wav", "secret", None));
        s.file_name = "b.wav".into();
        assert!(open_entry(Some(&v), s).locked);
    }

    #[test]
    fn plaintext_entry_opens_unlocked() {
        let o = open_entry(None, sample_entry("a.wav", "old plain", None));
        assert!(!o.locked);
        assert_eq!(o.transcription_text, "old plain");
    }
}
