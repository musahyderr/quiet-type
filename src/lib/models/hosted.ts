/**
 * The models Quiet Type offers, each downloaded from our own Hugging Face copy
 * of the package's file (same name, size and hash). Keep in step with
 * `HOSTED` in src-tauri/src/catalog/mod.rs; a Rust test checks the repos match.
 */
import { catalog, type CatalogModel } from "@handy-computer/models";

const HOSTED_REPOS: Readonly<Record<string, string>> = {
  "parakeet-tdt-0.6b-v3": "musahyderr/parakeet-tdt-0.6b-v3-gguf",
  "whisper-small": "musahyderr/whisper-small-gguf",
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
