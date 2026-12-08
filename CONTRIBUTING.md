# Contributing to Quiet Type

Thanks for wanting to help. Quiet Type is free, open-source voice typing that runs on your own
computer. It's maintained by one person, so small, focused help goes a long way.

## Ways to help

- **Report a bug.** Open an issue with the [bug report form](https://github.com/musahyderr/quiet-type/issues/new?template=bug_report.md).
- **Suggest an idea.** Open an issue with the [idea form](https://github.com/musahyderr/quiet-type/issues/new?template=feature_request.md).
  Say what you were trying to do and what got in the way.
- **Improve a translation.** See [CONTRIBUTING_TRANSLATIONS.md](CONTRIBUTING_TRANSLATIONS.md).
  The app speaks 29 languages, and native speakers checking them helps most.
- **Fix something.** Bug fixes are the most welcome code changes. For a bigger change or a new
  feature, open an issue first so we can agree on it before you spend time on code.
- **Send feedback** by email: [musahyder7@gmail.com](mailto:musahyder7@gmail.com?subject=Quiet%20Type%20feedback).

## What Quiet Type stands for

Every change should keep these true:

- **Your voice stays on your computer.** Speech is never sent anywhere. The only network
  requests are model downloads and the update check, both listed in
  [security/network-allowlist.json](security/network-allowlist.json).
- **No account and no tracking.**
- **Simple to use.** Fewer settings that do the right thing beat many switches.
- **Simple code.** Clear and easy to follow, over clever.

## Reporting a bug

Search the [open and closed issues](https://github.com/musahyderr/quiet-type/issues?q=is%3Aissue) first. Then include:

- the Quiet Type version (Settings → About)
- your Windows version, processor and graphics card
- what you did, what you expected, and what happened instead
- screenshots, and the log files if you can (press Ctrl+Shift+D to show the Debug page, which has a Log files link)

## Building it yourself

You need [Rust](https://rustup.rs/) (latest stable), [Bun](https://bun.sh/), and the
platform tools listed in [BUILD.md](BUILD.md). On Windows that's the Visual Studio Build
Tools with the C++ workload and CMake.

```bash
git clone https://github.com/YOUR_USERNAME/quiet-type.git
cd quiet-type
bun install

# The voice-detection model the app needs to start
mkdir -p src-tauri/resources/models
curl -L -o src-tauri/resources/models/silero-vad-v6.2-F32.gguf https://huggingface.co/handy-computer/silero-vad-v6.2-gguf/resolve/main/silero-vad-v6.2-F32.gguf

bun run tauri dev      # run it
bun run tauri build    # make an installer
```

[AGENTS.md](AGENTS.md) explains how the code is laid out: the Rust side in `src-tauri/src/`
and the React side in `src/`.

## Sending a pull request

1. Fork the repository and make a branch: `fix/short-name` or `feat/short-name`.
2. Keep it to **one fix or feature** per pull request.
3. Before you commit, run:
   ```bash
   bun run lint
   bun run format
   bun run check:translations
   cd src-tauri && cargo clippy && cargo test
   ```
4. Every piece of text people see goes through translations
   (`src/i18n/locales/en/translation.json`), never typed straight into a component.
5. Use [conventional commit](https://www.conventionalcommits.org/) messages (`fix:`, `feat:`,
   `docs:`, `refactor:`, `chore:`), and say _why_ the change is needed.
6. Open the pull request and fill in the template. Automated reviews (CodeRabbit) may leave
   comments. They're suggestions, and a person makes the final call.

**AI tools are welcome.** Say in the pull request which ones you used and how much. Write the
description yourself, in your own words.

## Security problems

Please don't open a public issue for a security hole. Email
[musahyder7@gmail.com](mailto:musahyder7@gmail.com?subject=Quiet%20Type%20security) instead.

## Credit and license

Quiet Type is built on [Handy](https://github.com/cjpais/Handy) by CJ Pais, and we're grateful
for it. By contributing, you agree that your work is shared under the [MIT License](LICENSE).
