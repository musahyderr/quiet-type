"""Prepares a Quiet Type release for in-app updates.

    python scripts/make_update_manifest.py "<path to Quiet Type_X.Y.Z_x64-setup.exe>" [--notes "What changed"]
        [--mac <quiet-type-...-apple-darwin.app.tar.gz> ...] [--dmg <Quiet Type_X.Y.Z_....dmg> ...]

What it does:
  1. Copies the installer into a new folder next to it, under the name the release uses
     (QuietType-X.Y.Z-x64-setup.exe). Mac files from the cloud build, if given, are copied too,
     as QuietType-X.Y.Z-mac-apple-silicon.app.tar.gz / -mac-intel.app.tar.gz (the in-app update
     files) and QuietType-X.Y.Z-mac-apple-silicon.dmg / -mac-intel.dmg (the downloads).
  2. Signs the installer and each Mac update file with your update key by running
     `bun tauri signer sign`. The key is read by the Tauri signer from TAURI_SIGNING_PRIVATE_KEY_PATH
     and TAURI_SIGNING_PRIVATE_KEY_PASSWORD in your own shell; this script never reads, prints or
     stores it.
  3. Checks every signature was made by the key whose public half is in src-tauri/tauri.conf.json.
  4. Writes latest.json, the file installed copies of Quiet Type read to learn about the update.
  5. Prints the command that uploads all the files to the GitHub release.

It refuses to run if the public key in tauri.conf.json is empty, if the installer is not the
setup.exe (an .msi would install a second copy next to the first), if any file's version differs
from the version in tauri.conf.json, or if two Mac files are for the same kind of Mac. Everything
is checked before anything is signed.
"""

import argparse
import base64
import binascii
import datetime
import json
import plistlib
import re
import shutil
import struct
import subprocess
import sys
import tarfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONF = ROOT / "src-tauri" / "tauri.conf.json"
REPO = "musahyderr/quiet-type"


class ReleaseError(Exception):
    pass


def asset_name(version: str) -> str:
    return f"QuietType-{version}-x64-setup.exe"


# Mac kinds: the Tauri name of the processor, the updater's platform key, and the words used in
# the release's file names.
MAC_KINDS = {
    "aarch64": {"platform": "darwin-aarch64", "label": "mac-apple-silicon"},
    "x86_64": {"platform": "darwin-x86_64", "label": "mac-intel"},
}
# CPU types in a Mach-O program header.
MACHO_CPU = {0x0100000C: "aarch64", 0x01000007: "x86_64"}


def mac_update_name(version: str, arch: str) -> str:
    return f"QuietType-{version}-{MAC_KINDS[arch]['label']}.app.tar.gz"


def mac_dmg_name(version: str, arch: str) -> str:
    return f"QuietType-{version}-{MAC_KINDS[arch]['label']}.dmg"


def release_url(version: str, name: str) -> str:
    return f"https://github.com/{REPO}/releases/download/v{version}/{name}"


def build_manifest(
    version: str, notes: str, signature: str, pub_date: str, mac_signatures: dict | None = None
) -> dict:
    """latest.json. `mac_signatures` maps a Mac kind ("aarch64", "x86_64") to its update's signature."""
    entry = {"signature": signature, "url": release_url(version, asset_name(version))}
    # Quiet Type installs per user with the NSIS setup.exe, so both Windows keys point at it.
    platforms = {"windows-x86_64": dict(entry), "windows-x86_64-nsis": dict(entry)}
    for arch, sig in sorted((mac_signatures or {}).items()):
        platforms[MAC_KINDS[arch]["platform"]] = {
            "signature": sig,
            "url": release_url(version, mac_update_name(version, arch)),
        }
    return {"version": version, "notes": notes, "pub_date": pub_date, "platforms": platforms}


@dataclass
class MacFile:
    path: Path
    arch: str  # "aarch64" or "x86_64"


def macho_arch(head: bytes) -> str:
    """The Mac kind a program was built for, from the first 8 bytes of the file."""
    if len(head) < 8:
        raise ReleaseError("the app's program file is too short")
    magic, cpu = struct.unpack("<II", head[:8])
    if magic == 0xFEEDFACF:
        if cpu in MACHO_CPU:
            return MACHO_CPU[cpu]
        raise ReleaseError(f"the app's program is for an unknown processor ({cpu:#x})")
    if head[:4] in (b"\xca\xfe\xba\xbe", b"\xca\xfe\xba\xbf"):
        raise ReleaseError("the app is a universal (two-processor) build; use one file per kind of Mac")
    raise ReleaseError("the app's program is not a 64-bit Mac program")


def inspect_mac_update(path: Path, version: str) -> MacFile:
    """Checks a .app.tar.gz from the cloud build and returns which kind of Mac it is for.

    Reads the archive without unpacking it: one .app folder at the top, its Info.plist version
    equal to `version`, and its program built for Apple silicon or Intel.
    """
    name = path.name
    if not name.endswith(".app.tar.gz"):
        raise ReleaseError(f"{name} is not a Mac update file (.app.tar.gz from the cloud build).")
    try:
        with tarfile.open(path, "r:gz") as tar:
            members = tar.getmembers()
            tops = {m.name.lstrip("./").split("/")[0] for m in members if m.name.strip("./")}
            if len(tops) != 1 or not next(iter(tops)).endswith(".app"):
                raise ReleaseError(f"{name} should hold exactly one .app folder, found {sorted(tops)}.")
            for m in members:
                if m.name.startswith("/") or ".." in Path(m.name).parts:
                    raise ReleaseError(f"{name} holds an unsafe path: {m.name}")
            app = next(iter(tops))
            by_name = {m.name.lstrip("./"): m for m in members}

            def read(inner: str, limit: int | None = None) -> bytes:
                member = by_name.get(f"{app}/{inner}")
                f = tar.extractfile(member) if member else None
                if f is None:
                    raise ReleaseError(f"{name} has no {app}/{inner}.")
                return f.read(limit) if limit else f.read()

            info = plistlib.loads(read("Contents/Info.plist"))
            found = str(info.get("CFBundleShortVersionString", ""))
            if found != version:
                raise ReleaseError(f"{name} is version {found or 'unknown'}, but tauri.conf.json says {version}.")
            exe = info.get("CFBundleExecutable")
            if not exe:
                raise ReleaseError(f"{name}: Info.plist names no program (CFBundleExecutable).")
            try:
                arch = macho_arch(read(f"Contents/MacOS/{exe}", 8))
            except ReleaseError as e:
                raise ReleaseError(f"{name}: {e}") from e
    except (tarfile.TarError, OSError, EOFError, plistlib.InvalidFileException, ValueError) as e:
        raise ReleaseError(f"{name} can't be read as a Mac update file ({e}).") from e
    return MacFile(path, arch)


def inspect_dmg(path: Path, version: str) -> MacFile:
    """Checks a .dmg from the cloud build by its name, e.g. "Quiet Type_0.10.3_aarch64.dmg"."""
    name = path.name
    if not name.lower().endswith(".dmg"):
        raise ReleaseError(f"{name} is not a .dmg.")
    found = re.findall(r"\d+\.\d+\.\d+", name)
    if not found or found[0] != version:
        raise ReleaseError(f"{name} is version {found[0] if found else 'unknown'}, but tauri.conf.json says {version}.")
    lowered = name.lower()
    if "aarch64" in lowered or "arm64" in lowered:
        return MacFile(path, "aarch64")
    if "x64" in lowered or "x86_64" in lowered:
        return MacFile(path, "x86_64")
    raise ReleaseError(f"Can't tell from its name which kind of Mac {name} is for.")


def one_per_kind(files: list[MacFile], what: str) -> None:
    seen: dict[str, Path] = {}
    for f in files:
        if f.arch in seen:
            raise ReleaseError(
                f"{seen[f.arch].name} and {f.path.name} are both {what} for {MAC_KINDS[f.arch]['label']}."
            )
        seen[f.arch] = f.path


def key_id(text: str) -> bytes:
    """The 8-byte key id inside a Tauri (minisign) public key or signature."""
    try:
        lines = base64.b64decode(text.strip(), validate=True).decode().splitlines()
        raw = base64.b64decode(lines[1].strip(), validate=True)
    except (binascii.Error, UnicodeDecodeError, IndexError, ValueError) as e:
        raise ReleaseError(f"not a Tauri key or signature ({e})") from e
    if len(raw) < 10:
        raise ReleaseError("not a Tauri key or signature (too short)")
    return raw[2:10]


def check_installer_name(installer: Path, version: str) -> None:
    name = installer.name
    if not name.lower().endswith("-setup.exe"):
        raise ReleaseError(f"{name} is not the setup.exe installer. Use the file from bundle\\nsis.")
    found = re.findall(r"\d+\.\d+\.\d+", name)
    if found and found[0] != version:
        raise ReleaseError(f"{name} is version {found[0]}, but tauri.conf.json says {version}.")


def require_pubkey(conf: dict) -> str:
    pubkey = conf.get("plugins", {}).get("updater", {}).get("pubkey", "")
    if not pubkey.strip():
        raise ReleaseError(
            "The public key in src-tauri/tauri.conf.json (plugins.updater.pubkey) is empty. "
            "Paste the contents of your .pub key file there first."
        )
    return pubkey.strip()


def sign(file: Path) -> str:
    bun = shutil.which("bun")
    if not bun:
        raise ReleaseError("bun is not installed or not on PATH.")
    result = subprocess.run([bun, "tauri", "signer", "sign", str(file)], cwd=ROOT)
    if result.returncode != 0:
        raise ReleaseError(
            "Signing failed. Set TAURI_SIGNING_PRIVATE_KEY_PATH and TAURI_SIGNING_PRIVATE_KEY_PASSWORD "
            "in this terminal first (see docs/RELEASING.md)."
        )
    sig = Path(str(file) + ".sig")
    if not sig.exists():
        raise ReleaseError(f"The signer did not write {sig.name}.")
    return sig.read_text(encoding="utf-8").strip()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("installer", type=Path)
    parser.add_argument("--notes", default="", help="Short text about what changed")
    parser.add_argument(
        "--mac", type=Path, action="append", default=[], help="A Mac .app.tar.gz from the cloud build (repeat for each)"
    )
    parser.add_argument(
        "--dmg", type=Path, action="append", default=[], help="A Mac .dmg from the cloud build (repeat for each)"
    )
    args = parser.parse_args()
    try:
        conf = json.loads(CONF.read_text(encoding="utf-8"))
        version = conf["version"]
        pubkey = require_pubkey(conf)
        installer = args.installer.resolve()
        if not installer.is_file():
            raise ReleaseError(f"{installer} does not exist.")
        check_installer_name(installer, version)
        for f in args.mac + args.dmg:
            if not f.resolve().is_file():
                raise ReleaseError(f"{f.resolve()} does not exist.")
        # Check every file before signing anything.
        mac_updates = [inspect_mac_update(f.resolve(), version) for f in args.mac]
        dmgs = [inspect_dmg(f.resolve(), version) for f in args.dmg]
        one_per_kind(mac_updates, "update files")
        one_per_kind(dmgs, "downloads")

        out = installer.parent / f"update-v{version}"
        out.mkdir(exist_ok=True)

        def sign_checked(file: Path) -> str:
            signature = sign(file)
            if key_id(signature) != key_id(pubkey):
                raise ReleaseError(
                    f"{file.name} was signed with a different key than the public key in tauri.conf.json. "
                    "Installed copies would refuse this update."
                )
            return signature

        copy = out / asset_name(version)
        shutil.copyfile(installer, copy)
        uploads = [copy]
        signature = sign_checked(copy)

        mac_signatures = {}
        for m in mac_updates:
            mac_copy = out / mac_update_name(version, m.arch)
            shutil.copyfile(m.path, mac_copy)
            mac_signatures[m.arch] = sign_checked(mac_copy)
            uploads.append(mac_copy)
        for d in dmgs:
            dmg_copy = out / mac_dmg_name(version, d.arch)
            shutil.copyfile(d.path, dmg_copy)
            uploads.append(dmg_copy)

        pub_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        manifest = build_manifest(version, args.notes, signature, pub_date, mac_signatures)
        (out / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        uploads.append(out / "latest.json")
    except ReleaseError as e:
        print(f"Stopped: {e}", file=sys.stderr)
        return 1

    print(f"\nReady in {out}")
    print("In-app updates for: " + ", ".join(manifest["platforms"]))
    missing = [MAC_KINDS[a]["label"] for a in MAC_KINDS if a not in mac_signatures]
    if missing:
        print("No in-app update for: " + ", ".join(missing) + " (those copies just won't be offered this version)")
    print("Upload these files to the release (it must exist, and be published as Latest):")
    files = " ".join(f'"{f}"' for f in uploads)
    print(f"  gh release upload v{version} {files} -R {REPO} --clobber")
    return 0


if __name__ == "__main__":
    sys.exit(main())
