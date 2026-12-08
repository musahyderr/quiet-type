"""Quiet Type: write src-tauri/resources/THIRD_PARTY_NOTICES.txt.

Lists every Rust crate and npm package that ships inside Quiet Type (Windows, macOS
and Linux builds) with its licence and the licence text found in its source folder,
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
TARGETS = [
    "x86_64-pc-windows-msvc",
    "aarch64-apple-darwin",
    "x86_64-apple-darwin",
    "x86_64-unknown-linux-gnu",
]
LICENSE_PREFIXES = ("license", "licence", "copying", "notice", "copyright", "unlicense")

# The hand-written part (licence, models, fonts, sounds) lives in its own file.
HEADER = (ROOT / "scripts" / "notices_header.txt").read_text(encoding="utf-8")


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
