"""Quiet Type: write src-tauri/resources/THIRD_PARTY_NOTICES.txt.

Lists every Rust crate and npm package that ships inside Quiet Type (Windows and
macOS builds) with its licence and the licence text found in its source folder,
plus credits for the speech models and fonts. MIT, BSD, Apache, ISC, OFL and
CC-BY all require these notices to travel with the app.

Run from the repo root after changing dependencies:
    python scripts/generate_notices.py
Needs `cargo` and an installed `node_modules` (bun install).
"""

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src-tauri" / "resources" / "THIRD_PARTY_NOTICES.txt"
TARGETS = ["x86_64-pc-windows-msvc", "aarch64-apple-darwin"]
LICENSE_PREFIXES = ("license", "licence", "copying", "notice", "copyright", "unlicense")

HEADER = """Quiet Type - licences and credits
===================================

Quiet Type is based on Handy (https://github.com/cjpais/Handy).

MIT License

Copyright (c) 2025 CJ Pais

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Speech models (downloaded by the app on request; not part of the installer)
--------------------------------------------------------------------------
- Parakeet TDT 0.6B (v2, v3) and other Parakeet/Canary models by NVIDIA,
  licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/).
  Converted to GGUF format for on-device use; the weights are otherwise unchanged.
  Source: https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3
- Whisper by OpenAI, MIT License, Copyright (c) 2022 OpenAI.
  Source: https://github.com/openai/whisper ; files from
  https://huggingface.co/ggerganov/whisper.cpp and GGUF conversions.
- Other offered models keep the licence shown for them in the app
  (Apache-2.0, MIT or CC-BY-4.0 only).

Fonts
-----
- Manrope, Copyright 2018 The Manrope Project Authors, SIL Open Font License 1.1.
- Instrument Serif, Copyright 2022 The Instrument Serif Project Authors,
  SIL Open Font License 1.1.
- Noto Sans CJK (subset), Copyright 2014-2021 Adobe, SIL Open Font License 1.1.
  Full OFL text: https://openfontlicense.org

Sounds
------
- Start and stop sounds were synthesised for Quiet Type (original work).

"""


def licence_texts(folder: Path) -> list[str]:
    texts = []
    if not folder.is_dir():
        return texts
    for f in sorted(folder.iterdir()):
        if f.is_file() and f.name.lower().startswith(LICENSE_PREFIXES):
            try:
                texts.append(f.read_text(encoding="utf-8", errors="replace").strip())
            except OSError:
                pass
    return texts


def rust_packages() -> dict:
    found = {}
    for target in TARGETS:
        meta = json.loads(
            subprocess.check_output(
                ["cargo", "metadata", "--format-version", "1", "--filter-platform", target],
                cwd=ROOT / "src-tauri",
            )
        )
        pkgs = {p["id"]: p for p in meta["packages"]}
        nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
        root = meta["resolve"]["root"]
        stack, seen = [root], set()
        while stack:  # walk normal (shipped) dependencies only
            pid = stack.pop()
            if pid in seen:
                continue
            seen.add(pid)
            for dep in nodes[pid]["deps"]:
                if any(k["kind"] is None for k in dep["dep_kinds"]):
                    stack.append(dep["pkg"])
        for pid in seen:
            if pid == root:
                continue
            p = pkgs[pid]
            found[(p["name"], p["version"])] = p
    return found


def npm_packages() -> dict:
    nm = ROOT / "node_modules"
    top = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    stack, found = list(top.get("dependencies", {})), {}
    while stack:
        name = stack.pop()
        pj = nm / name / "package.json"
        if name in found or not pj.exists():
            continue
        data = json.loads(pj.read_text(encoding="utf-8"))
        found[name] = (data, nm / name)
        stack.extend(data.get("dependencies", {}))
    return found


def main() -> int:
    out = [HEADER]
    rust = rust_packages()
    out.append(f"Rust libraries ({len(rust)})\n" + "-" * 30 + "\n")
    for (name, version), p in sorted(rust.items()):
        texts = licence_texts(Path(p["manifest_path"]).parent)
        lic = p.get("license") or (texts and "see licence text below") or "UNKNOWN"
        out.append(f"\n=== {name} {version} ({lic})\n")
        if p.get("repository"):
            out.append(f"Source: {p['repository']}\n")
        for text in texts:
            out.append(text + "\n")
    npm = npm_packages()
    out.append(f"\n\nJavaScript libraries ({len(npm)})\n" + "-" * 30 + "\n")
    for name, (data, folder) in sorted(npm.items()):
        lic = data.get("license") or "UNKNOWN"
        if isinstance(lic, dict):
            lic = lic.get("type", "UNKNOWN")
        out.append(f"\n=== {name} {data.get('version', '')} ({lic})\n")
        for text in licence_texts(folder):
            out.append(text + "\n")
    OUT.write_text("".join(out), encoding="utf-8", newline="\n")
    unknown = [n for (n, _), p in rust.items() if not p.get("license") and not p.get("license_file")]
    print(f"wrote {OUT.relative_to(ROOT)}: {len(rust)} crates, {len(npm)} npm packages")
    if unknown:
        print("crates without a licence field:", ", ".join(sorted(unknown)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
