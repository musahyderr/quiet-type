<div align="center">

<img src="docs/assets/banner.png" alt="Quiet Type: speak into the quiet. Free voice typing for Windows." width="100%">

<h1>Quiet Type</h1>

<p><b>Free, offline voice typing for Windows.</b><br>
Hold a key, talk, and your words are typed wherever your cursor is. Nothing you say leaves your computer.</p>

<p>
<a href="https://github.com/musahyderr/quiet-type/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/musahyderr/quiet-type?label=release&color=8e68de"></a>
<a href="https://github.com/musahyderr/quiet-type/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/musahyderr/quiet-type/total?color=4e70e2"></a>
<a href="https://github.com/musahyderr/quiet-type/actions/workflows/main-build.yml"><img alt="Build and proof checks" src="https://img.shields.io/github/actions/workflow/status/musahyderr/quiet-type/main-build.yml?branch=main&label=build%20%26%20proof%20checks"></a>
<a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/github/license/musahyderr/quiet-type?color=5cc4b0"></a>
<br>
<a href="https://github.com/musahyderr/quiet-type/actions/workflows/test.yml"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/musahyderr/quiet-type/test.yml?branch=main&label=tests"></a>
<a href="https://github.com/musahyderr/quiet-type/actions/workflows/code-quality.yml"><img alt="Code quality" src="https://img.shields.io/github/actions/workflow/status/musahyderr/quiet-type/code-quality.yml?branch=main&label=code%20quality"></a>
<br>
<img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4">
<a href="security/network-allowlist.json"><img alt="Works offline" src="https://img.shields.io/badge/works-offline-2ea44f"></a>
<img alt="No account, no tracking" src="https://img.shields.io/badge/no%20account-no%20tracking-2ea44f">
<br>
<img alt="Built with Rust" src="https://img.shields.io/badge/Rust-black?logo=rust">
<img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24c8db?logo=tauri&logoColor=white">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white">
<img alt="React" src="https://img.shields.io/badge/React-20232a?logo=react&logoColor=61dafb">
</p>

<p>
<a href="https://quiet-type.pages.dev"><b>Website</b></a> ·
<a href="https://github.com/musahyderr/quiet-type/releases/latest"><b>Download</b></a> ·
<a href="https://buymeacoffee.com/hydersyed"><b>Buy me a coffee</b></a> ·
<a href="mailto:musahyder7@gmail.com?subject=Quiet%20Type%20feedback"><b>Feedback</b></a>
</p>

</div>

---

## What it does

- **Type with your voice, in any app.** Hold your shortcut (Right Ctrl by default), speak, let go.
  The words appear where your cursor is: email, Word, a browser, a chat.
- **Live words.** Text appears while you talk: guessed words in grey, confirmed words in white.
- **Fully on your computer.** After a one-time model download, it works with the internet off.
- **Many languages.** Pick from free speech models, each listed with its languages, size and what
  it's best at. Parakeet is the default for English.
- **A pill that listens.** A small drop opens into a glass card while you talk, with a short
  flourish when your words are typed.
- **Colour themes.** Slow, painted scenes (Cotton Candy, Blue Lagoon, Frutiger Aero) behind the
  window and the pill.
- **Speech to text only.** No AI rewriting, no cloud, no account.

## Download

| System                        | File                                                                                                    | Notes                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Windows 10 and 11 (64-bit)    | `QuietType-x.y.z-x64-setup.exe` on [Releases](https://github.com/musahyderr/quiet-type/releases/latest) | Recommended. Setup adds Microsoft WebView2 if it's missing. |
| Mac (Apple silicon and Intel) | `.dmg`                                                                                                  | Coming soon.                                                |
| Linux (64-bit)                | `.deb`, `.rpm`, `.AppImage`                                                                             | Coming soon.                                                |

**Windows may say "Windows protected your PC"** because the installer isn't signed yet. Choose
**More info**, then **Run anyway**. Every file's SHA-256 is listed next to it on the release page,
so you can check your download with `Get-FileHash` in PowerShell. To remove Quiet Type, use
**Settings > Apps**.

Mac users, the first time: open **System Settings > Privacy & Security** and click **Open Anyway**.
Full steps are in [docs/RELEASING.md](docs/RELEASING.md#what-mac-users-must-do-the-first-time).

## Privacy

Quiet Type uses the internet for two things only:

1. The one-time download of the speech model you choose, from Hugging Face.
2. A check on GitHub for a new version when the app starts. It sends only the app's version, and
   you can turn it off in Settings.

Your recordings and transcripts stay on your computer and are encrypted there. This program will
not transfer any information to other networked systems unless specifically requested by the user
or the person installing or operating it.

**How you can check:** every push runs the proof checks in
[main-build.yml](.github/workflows/main-build.yml). They confirm that the app works with its
internet blocked, that the code contains only the addresses listed in
[network-allowlist.json](security/network-allowlist.json), and that every library uses an allowed
licence.

## Support Quiet Type

Quiet Type is free and made by one student.

- **[Buy me a coffee](https://buymeacoffee.com/hydersyed).** Any amount helps me build more
  open-source software and make Quiet Type better.
- **Sponsor it.** People and companies who want their name on the website can
  [email me about sponsoring](mailto:musahyder7@gmail.com?subject=Sponsoring%20Quiet%20Type).
- **Star this repository.** It helps other people find it.
- **Help with the code or a translation.** See [CONTRIBUTING.md](CONTRIBUTING.md).

## Build from source

You need [Rust](https://rustup.rs/), [Bun](https://bun.sh/) and the platform tools in
[BUILD.md](BUILD.md).

```bash
bun install
bun run tauri dev      # run it
bun run tauri build    # make an installer
```

## Code signing policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation (applied for;
releases are unsigned until approved).

- Committers and reviewers: [musahyderr](https://github.com/musahyderr)
- Approvers: [musahyderr](https://github.com/musahyderr)

Only installers built by this repository's GitHub Actions from its own source are signed.

## Licence

MIT. See [LICENSE](LICENSE).

You're welcome to use this code in your own project. The MIT licence asks one thing: keep the
[LICENSE](LICENSE) file, with its copyright lines, in any copy or app built from it. A visible
credit is appreciated, for example: _Based on [Quiet Type](https://github.com/musahyderr/quiet-type) (MIT)._
The licence covers the code, not the name or the logo: if you publish a changed version, please
give it a different name and logo.

## Credits

- Made by [musahyderr](https://github.com/musahyderr).
- [Claude Code](https://claude.com/claude-code), Anthropic's AI coding assistant, helped write and
  review much of the code, the website and the docs.
- Grew out of [Handy](https://github.com/cjpais/Handy) by CJ Pais (MIT).
- [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) by NVIDIA (CC-BY-4.0): English speech model.
- [Whisper small](https://huggingface.co/openai/whisper-small) by OpenAI (Apache-2.0): Hindi and Urdu speech model.
- [Silero VAD](https://github.com/snakers4/silero-vad) by the Silero Team (MIT): tells speech from silence.

<details>
<summary>Other speech models you can pick in the app</summary>

These are GGUF copies on Hugging Face, pinned to one commit and checked against a SHA-256 hash:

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

</details>

The speech models are not ours: each keeps its maker's licence (listed in the app under
About → Licences and in [THIRD_PARTY_NOTICES](src-tauri/resources/THIRD_PARTY_NOTICES.txt)).

## Built with Claude Code

Quiet Type is built by one developer working with [Claude Code](https://claude.com/claude-code), Anthropic's coding agent, for planning, code, tests and docs. Commits made together with Claude credit it as a co-author.
