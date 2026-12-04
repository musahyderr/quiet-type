//! Quiet Type: switch to the speech model that suits the chosen language.
//!
//! Picking Hindi or Urdu switches to Whisper (Parakeet cannot write those
//! scripts); picking English switches back to an English Parakeet model, which
//! is faster. "Auto" and other languages leave the current model alone. Only
//! models that are already downloaded are used, so this never starts a download.

use std::sync::Arc;

use log::{info, warn};
use tauri::{AppHandle, Manager};

use crate::managers::model::ModelManager;
use crate::settings;

/// Models to try for a language, best first.
pub(crate) fn preferred_models(language: &str) -> &'static [&'static str] {
    match language {
        "hi" | "ur" => &[
            "whisper-small",
            "whisper-large-v3-turbo",
            "whisper-medium",
            "whisper-large-v3",
        ],
        "en" => &["parakeet-unified-en-0.6b", "parakeet-tdt-0.6b-v3"],
        _ => &[],
    }
}

/// The first preferred model for `language` that is downloaded.
fn downloaded_model_for(app: &AppHandle, language: &str) -> Option<String> {
    let models = app.state::<Arc<ModelManager>>();
    preferred_models(language)
        .iter()
        .find(|id| models.get_model_info(id).is_some_and(|m| m.is_downloaded))
        .map(|id| id.to_string())
}

/// Called after the language changes (settings window or tray). Loads in the
/// background so the language menu never waits for a model.
pub fn switch_for_language(app: &AppHandle, language: &str) {
    let Some(model_id) = downloaded_model_for(app, language) else {
        if !preferred_models(language).is_empty() {
            info!("orbit: no downloaded model suited to '{language}'; keeping the current one");
        }
        return;
    };
    if settings::get_settings(app).selected_model == model_id {
        return;
    }
    let app = app.clone();
    let language = language.to_string();
    std::thread::spawn(move || {
        match crate::commands::models::switch_active_model(&app, &model_id) {
            Ok(()) => info!("orbit: switched to {model_id} for '{language}'"),
            Err(e) => warn!("orbit: could not switch to {model_id} for '{language}': {e}"),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::preferred_models;

    #[test]
    fn hindi_and_urdu_prefer_whisper_small() {
        assert_eq!(preferred_models("hi")[0], "whisper-small");
        assert_eq!(preferred_models("ur")[0], "whisper-small");
    }

    #[test]
    fn english_prefers_parakeet() {
        assert!(preferred_models("en")[0].starts_with("parakeet"));
    }

    #[test]
    fn auto_and_other_languages_do_not_switch() {
        assert!(preferred_models("auto").is_empty());
        assert!(preferred_models("fr").is_empty());
    }
}
