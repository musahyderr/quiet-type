# Quiet Type

Speech to text for Windows and Mac, entirely on your own computer. Hold your
shortcut (by default Right Ctrl on Windows, Option+Space on Mac), talk, and your
words type themselves in where your cursor is. Nothing is uploaded.

- **Live words** type in as you speak, guessed words grey, confirmed words white.
- **Mercury pill**: a liquid mercury drop with a rainbow inside that grows into a
  glass card as you talk. Two designs: Mercury caret and Dot bloom.
- **English, Hindi and Urdu**: Parakeet for English, Whisper small for Hindi and
  Urdu, switched automatically when you pick the language.
- **Speech to text only**: no AI rewriting, no cloud.

## Build

See [BUILD.md](BUILD.md) for building from source. Every push runs the proof
checks in [.github/workflows/main-build.yml](.github/workflows/main-build.yml):
the app works with its internet blocked, contacts only the addresses listed in
[security/network-allowlist.json](security/network-allowlist.json), and uses
only allowed licences.

## Download

Windows installers are on the [Releases](https://github.com/musahyderr/quiet-type/releases)
page, built by this repo's public cloud build. Until the installer is signed, Windows may say
"Windows protected your PC": choose **More info**, then **Run anyway**. To remove Quiet Type,
use Windows' **Settings > Apps**.

Releases that include Mac files have a `.dmg` for Apple-silicon Macs (M1 and newer) and one for
Intel Macs. The Mac app isn't signed by Apple, so the first time macOS blocks it: open
**System Settings > Privacy & Security**, scroll down, and click **Open Anyway** next to the
message about Quiet Type. The full steps are in [docs/RELEASING.md](docs/RELEASING.md#what-mac-users-must-do-the-first-time).

Linux (x64) builds are being added: a `.deb`, an `.AppImage` and an `.rpm`. The default shortcut
there is Ctrl+Alt+Space.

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

The speech models are not ours: each keeps its maker's licence (listed in the app under
About → Licences and in [THIRD_PARTY_NOTICES](src-tauri/resources/THIRD_PARTY_NOTICES.txt)).
