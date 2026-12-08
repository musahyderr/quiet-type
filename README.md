# Quiet Type

Speech to text for Windows and Mac, entirely on your own computer. Hold your
shortcut (by default Right Ctrl on Windows, Option+Space on Mac), talk, and your
words type themselves in where your cursor is. Nothing is uploaded.

**Website and download:** [quiet-type.pages.dev](https://quiet-type.pages.dev) ·
**Support it:** [Buy me a coffee](https://buymeacoffee.com/hydersyed) ·
**Feedback:** [musahyder7@gmail.com](mailto:musahyder7@gmail.com?subject=Quiet%20Type%20feedback)

- **Live words** type in as you speak, guessed words grey, confirmed words white.
- **A pill that listens**: a small liquid drop that opens into a glass card while you talk,
  with a short flourish when your words are typed.
- **Colour themes**: Original, or one of three slow, painted scenes (Cotton Candy, Blue Lagoon,
  Frutiger Aero) behind the window and the pill.
- **Many languages**: pick from free speech models, each listed with its languages, size and
  what it's best at. Parakeet is the default for English.
- **Updates in the app**: when a new version is out, a click installs it (you can turn the
  check off).
- **Speech to text only**: no AI rewriting, no cloud.

## Build

See [BUILD.md](BUILD.md) for building from source. Every push runs the proof
checks in [.github/workflows/main-build.yml](.github/workflows/main-build.yml):
the app works with its internet blocked, contacts only the addresses listed in
[security/network-allowlist.json](security/network-allowlist.json), and uses
only allowed licences.

## Download

Windows installers are on the [Releases](https://github.com/musahyderr/quiet-type/releases)
page. GitHub shows each file's SHA-256 next to it, so you can check your download with
`Get-FileHash` in PowerShell. Setup fetches Microsoft
WebView2 if your computer doesn't have it. Until the installer is signed, Windows may say
"Windows protected your PC": choose **More info**, then **Run anyway**. To remove Quiet Type,
use Windows' **Settings > Apps**.

Releases that include Mac files have a `.dmg` for Apple-silicon Macs (M1 and newer) and one for
Intel Macs. The Mac app isn't signed by Apple, so the first time macOS blocks it: open
**System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to the
message about Quiet Type. The full steps are in [docs/RELEASING.md](docs/RELEASING.md#what-mac-users-must-do-the-first-time).

Linux (x64) builds are being added: a `.deb`, an `.AppImage` and an `.rpm`. The default shortcut
there is Ctrl+Alt+Space.

## Support

Quiet Type is free and made by one student. If it helps you:

- [Buy me a coffee](https://buymeacoffee.com/hydersyed): a one-off thank-you, any amount.
- Sponsor it: people and companies who want their name on the website can
  [email me about sponsoring](mailto:musahyder7@gmail.com?subject=Sponsoring%20Quiet%20Type).
- Star this repository, or [send feedback](mailto:musahyder7@gmail.com?subject=Quiet%20Type%20feedback).
- Fix a bug or translate the app: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Privacy

This program will not transfer any information to other networked systems unless specifically
requested by the user or the person installing or operating it. The app uses the internet for
two things only: the one-time download of a speech model you choose, from Hugging Face, and a
check on GitHub for a new version when the app starts. The update check sends only the app's
version, and you can turn it off in Settings. Your recordings and transcripts stay on your
computer and are encrypted there.

## Code signing policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation (applied for;
releases are unsigned until approved).

- Committers and reviewers: [musahyderr](https://github.com/musahyderr)
- Approvers: [musahyderr](https://github.com/musahyderr)

Only installers built by this repository's GitHub Actions from its own source are signed.

## Licence

MIT. See [LICENSE](LICENSE). Built on [Handy](https://github.com/cjpais/Handy) by CJ Pais (MIT).

### Using Quiet Type in your own project

You're welcome to. The MIT licence asks one thing: keep the [LICENSE](LICENSE) file, with both
copyright lines, in any copy or app built from this code. We'd also appreciate a visible credit,
for example in your README or About screen:

> Based on [Quiet Type](https://github.com/musahyderr/quiet-type) (MIT), which is built on
> [Handy](https://github.com/cjpais/Handy).

The licence covers the code, not the name or the logo. If you publish a changed version, please
give it a different name and logo so people don't mistake it for Quiet Type.

## Credits

- Made by [musahyderr](https://github.com/musahyderr), with [Claude Code](https://claude.com/claude-code)
  (Anthropic's AI coding assistant) helping write and review much of the code, the website and the docs.
- [Handy](https://github.com/cjpais/Handy) by CJ Pais (MIT): the app this one grew from.
- [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA (CC-BY-4.0): English speech model.
- [Whisper small](https://huggingface.co/openai/whisper-small) by OpenAI (Apache-2.0): Hindi and Urdu speech model.
- [Silero VAD](https://github.com/snakers4/silero-vad) by the Silero Team (MIT): tells speech from silence.

Other speech models you can pick in the app come straight from the Handy project's
GGUF copies on Hugging Face, pinned to one commit and checked against a SHA-256 hash:

- Parakeet Unified English 0.6B (CC-BY-4.0): [handy-computer/parakeet-unified-en-0.6b-gguf](https://huggingface.co/handy-computer/parakeet-unified-en-0.6b-gguf)
- Canary 180M Flash (CC-BY-4.0): [handy-computer/canary-180m-flash-gguf](https://huggingface.co/handy-computer/canary-180m-flash-gguf)
- Cohere Transcribe (Apache-2.0): [handy-computer/cohere-transcribe-03-2026-gguf](https://huggingface.co/handy-computer/cohere-transcribe-03-2026-gguf)
- Whisper Medium (Apache-2.0): [handy-computer/whisper-medium-gguf](https://huggingface.co/handy-computer/whisper-medium-gguf)
- Voxtral Mini 4B Realtime (Apache-2.0): [handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf](https://huggingface.co/handy-computer/Voxtral-Mini-4B-Realtime-2602-gguf)
- Parakeet Ultra (CC-BY-4.0): [handy-computer/parakeet-ultra-gguf](https://huggingface.co/handy-computer/parakeet-ultra-gguf)
- Parakeet TDT 0.6B v2 (CC-BY-4.0): [handy-computer/parakeet-tdt-0.6b-v2-gguf](https://huggingface.co/handy-computer/parakeet-tdt-0.6b-v2-gguf)
- Qwen3-ASR 0.6B (Apache-2.0): [handy-computer/Qwen3-ASR-0.6B-gguf](https://huggingface.co/handy-computer/Qwen3-ASR-0.6B-gguf)
- Canary 1B v2 (CC-BY-4.0): [handy-computer/canary-1b-v2-gguf](https://huggingface.co/handy-computer/canary-1b-v2-gguf)
- Canary-Qwen 2.5B (CC-BY-4.0): [handy-computer/canary-qwen-2.5b-gguf](https://huggingface.co/handy-computer/canary-qwen-2.5b-gguf)
- Cohere Transcribe Arabic (Apache-2.0): [handy-computer/cohere-transcribe-arabic-07-2026-gguf](https://huggingface.co/handy-computer/cohere-transcribe-arabic-07-2026-gguf)
- GigaAM v3 E2E-CTC (MIT): [handy-computer/gigaam-v3-e2e-ctc-gguf](https://huggingface.co/handy-computer/gigaam-v3-e2e-ctc-gguf)
- GigaAM v3 E2E-RNN-T (MIT): [handy-computer/gigaam-v3-e2e-rnnt-gguf](https://huggingface.co/handy-computer/gigaam-v3-e2e-rnnt-gguf)
- Granite Speech 5.0 470M TurboCTC (Apache-2.0): [handy-computer/granite-speech-5.0-470m-turboctc-gguf](https://huggingface.co/handy-computer/granite-speech-5.0-470m-turboctc-gguf)
- Granite Speech 4.1 2B (Apache-2.0): [handy-computer/granite-speech-4.1-2b-gguf](https://huggingface.co/handy-computer/granite-speech-4.1-2b-gguf)
- Parakeet TDT-CTC 110M (CC-BY-4.0): [handy-computer/parakeet-tdt_ctc-110m-gguf](https://huggingface.co/handy-computer/parakeet-tdt_ctc-110m-gguf)
- Qwen3-ASR 1.7B (Apache-2.0): [handy-computer/Qwen3-ASR-1.7B-gguf](https://huggingface.co/handy-computer/Qwen3-ASR-1.7B-gguf)
- Voxtral Mini 3B (Apache-2.0): [handy-computer/Voxtral-Mini-3B-2507-gguf](https://huggingface.co/handy-computer/Voxtral-Mini-3B-2507-gguf)
- Whisper Large v3 Turbo (Apache-2.0): [handy-computer/whisper-large-v3-turbo-gguf](https://huggingface.co/handy-computer/whisper-large-v3-turbo-gguf)
- Breeze-ASR-25 (Apache-2.0): [handy-computer/Breeze-ASR-25-gguf](https://huggingface.co/handy-computer/Breeze-ASR-25-gguf)
- Whisper Large v3 (Apache-2.0): [handy-computer/whisper-large-v3-gguf](https://huggingface.co/handy-computer/whisper-large-v3-gguf)

The speech models are not ours: each keeps its maker's licence (listed in the app under
About → Licences and in [THIRD_PARTY_NOTICES](src-tauri/resources/THIRD_PARTY_NOTICES.txt)).
