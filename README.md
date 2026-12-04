# Quiet Type

Speech to text for Windows, entirely on your own computer. Hold your shortcut
(Right Ctrl by default), talk, and your words type themselves in where your
cursor is. Nothing is uploaded.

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

## Licence

MIT. See [LICENSE](LICENSE). Built on [Handy](https://github.com/cjpais/Handy) by CJ Pais (MIT).
