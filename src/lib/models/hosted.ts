/**
 * The models Quiet Type offers and the Hugging Face repo each downloads from:
 * our own copies for the two main models, the Handy project's for the rest
 * (pinned and hash-checked by the app). Keep in step with `apply_hosting` in
 * src-tauri/src/catalog/mod.rs; a Rust test checks the repos match.
 */
import { catalog, type CatalogModel } from "@handy-computer/models";

const HOSTED_REPOS: Readonly<Record<string, string>> = {
  "parakeet-tdt-0.6b-v3": "musahyderr/parakeet-tdt-0.6b-v3-gguf",
  "whisper-small": "musahyderr/whisper-small-gguf",
  "parakeet-unified-en-0.6b": "handy-computer/parakeet-unified-en-0.6b-gguf",
  "canary-180m-flash": "handy-computer/canary-180m-flash-gguf",
  "cohere-transcribe-03-2026": "handy-computer/cohere-transcribe-03-2026-gguf",
  "whisper-medium": "handy-computer/whisper-medium-gguf",
  "Voxtral-Mini-4B-Realtime-2602":
    "handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf",
  "parakeet-ultra": "handy-computer/parakeet-ultra-gguf",
  "parakeet-tdt-0.6b-v2": "handy-computer/parakeet-tdt-0.6b-v2-gguf",
  "Qwen3-ASR-0.6B": "handy-computer/Qwen3-ASR-0.6B-gguf",
  "canary-1b-v2": "handy-computer/canary-1b-v2-gguf",
  "canary-qwen-2.5b": "handy-computer/canary-qwen-2.5b-gguf",
  "cohere-transcribe-arabic-07-2026":
    "handy-computer/cohere-transcribe-arabic-07-2026-gguf",
  "gigaam-v3-e2e-ctc": "handy-computer/gigaam-v3-e2e-ctc-gguf",
  "gigaam-v3-e2e-rnnt": "handy-computer/gigaam-v3-e2e-rnnt-gguf",
  "granite-speech-5.0-470m-turboctc":
    "handy-computer/granite-speech-5.0-470m-turboctc-gguf",
  "granite-speech-4.1-2b": "handy-computer/granite-speech-4.1-2b-gguf",
  "parakeet-tdt_ctc-110m": "handy-computer/parakeet-tdt_ctc-110m-gguf",
  "Qwen3-ASR-1.7B": "handy-computer/Qwen3-ASR-1.7B-gguf",
  "Voxtral-Mini-3B-2507": "handy-computer/Voxtral-Mini-3B-2507-gguf",
  "whisper-large-v3-turbo": "handy-computer/whisper-large-v3-turbo-gguf",
  "Breeze-ASR-25": "handy-computer/Breeze-ASR-25-gguf",
  "whisper-large-v3": "handy-computer/whisper-large-v3-gguf",
};

/** The repo the app downloads a catalog model from, if Quiet Type offers it. */
export const hostedRepoOf = (model: CatalogModel): string | undefined =>
  HOSTED_REPOS[model.id];

/** Speech models Quiet Type offers. */
export const HOSTED_ASR: CatalogModel[] = catalog.models.filter(
  (m) => m.role === "asr" && m.id in HOSTED_REPOS,
);

/** Offered speech models by the repo the app downloads them from. */
export const HOSTED_BY_REPO = new Map(
  HOSTED_ASR.map((m) => [HOSTED_REPOS[m.id], m] as const),
);
