import { LANGUAGES, supportsLanguage } from "../src/lib/constants/languages.ts";
import { HOSTED_ASR } from "../src/lib/models/hosted.ts";

const failures: string[] = [];

// These code variants must share one saved language so switching model families
// keeps it. Mirrors `canonical_language_code` in src-tauri/src/managers/model.rs.
for (const [a, b] of [
  ["no", "nb"],
  ["tl", "fil"],
  ["iw", "he"],
  ["jw", "jv"],
]) {
  if (!supportsLanguage([a], b) || !supportsLanguage([b], a)) {
    failures.push(`Language code \`${a}\` must remain equivalent to \`${b}\``);
  }
}

// Only the speech models Quiet Type offers reach the language picker.
const transcriptionModels = HOSTED_ASR;

for (const model of transcriptionModels) {
  for (const modelLanguage of model.languages ?? []) {
    const matching = LANGUAGES.filter((language) =>
      supportsLanguage([modelLanguage], language.code),
    );

    if (matching.length !== 1) {
      const matchSummary =
        matching.length === 0
          ? "no frontend language"
          : `ambiguous languages: ${matching
              .map((language) => language.code)
              .join(", ")}`;
      failures.push(`${model.name}: ${modelLanguage} (${matchSummary})`);
    }
  }
}

if (failures.length > 0) {
  console.error("Model language coverage check failed:\n");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(
  `Model language coverage: all catalog codes map to exactly one of ${LANGUAGES.length} frontend languages`,
);
