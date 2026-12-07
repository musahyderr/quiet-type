"""Prepares a Quiet Type release for in-app updates.

    python scripts/make_update_manifest.py "<path to Quiet Type_X.Y.Z_x64-setup.exe>" [--notes "What changed"]

What it does:
  1. Copies the installer into a new folder next to it, under the name the release uses
     (QuietType-X.Y.Z-x64-setup.exe).
  2. Signs that copy with your update key by running `bun tauri signer sign`. The key is read by the
     Tauri signer from TAURI_SIGNING_PRIVATE_KEY_PATH and TAURI_SIGNING_PRIVATE_KEY_PASSWORD in your
     own shell; this script never reads, prints or stores it.
  3. Checks the signature was made by the key whose public half is in src-tauri/tauri.conf.json.
  4. Writes latest.json, the file installed copies of Quiet Type read to learn about the update.
  5. Prints the command that uploads both files to the GitHub release.

It refuses to run if the public key in tauri.conf.json is empty, if the installer is not the
setup.exe (an .msi would install a second copy next to the first) or if its version differs from
the version in tauri.conf.json.
"""

import argparse
import base64
import binascii
import datetime
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONF = ROOT / "src-tauri" / "tauri.conf.json"
REPO = "musahyderr/quiet-type"


class ReleaseError(Exception):
    pass


def asset_name(version: str) -> str:
    return f"QuietType-{version}-x64-setup.exe"


def build_manifest(version: str, notes: str, signature: str, pub_date: str) -> dict:
    url = f"https://github.com/{REPO}/releases/download/v{version}/{asset_name(version)}"
    entry = {"signature": signature, "url": url}
    # Quiet Type installs per user with the NSIS setup.exe, so both Windows keys point at it.
    return {
        "version": version,
        "notes": notes,
        "pub_date": pub_date,
        "platforms": {"windows-x86_64": dict(entry), "windows-x86_64-nsis": dict(entry)},
    }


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
    args = parser.parse_args()
    try:
        conf = json.loads(CONF.read_text(encoding="utf-8"))
        version = conf["version"]
        pubkey = require_pubkey(conf)
        installer = args.installer.resolve()
        if not installer.is_file():
            raise ReleaseError(f"{installer} does not exist.")
        check_installer_name(installer, version)

        out = installer.parent / f"update-v{version}"
        out.mkdir(exist_ok=True)
        copy = out / asset_name(version)
        shutil.copyfile(installer, copy)
        signature = sign(copy)
        if key_id(signature) != key_id(pubkey):
            raise ReleaseError(
                "The installer was signed with a different key than the public key in tauri.conf.json. "
                "Installed copies would refuse this update."
            )

        pub_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        manifest = build_manifest(version, args.notes, signature, pub_date)
        (out / "latest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    except ReleaseError as e:
        print(f"Stopped: {e}", file=sys.stderr)
        return 1

    print(f"\nReady in {out}")
    print("Upload both files to the release (it must exist, and be published as Latest):")
    print(f'  gh release upload v{version} "{copy}" "{out / "latest.json"}" -R {REPO} --clobber')
    return 0


if __name__ == "__main__":
    sys.exit(main())
