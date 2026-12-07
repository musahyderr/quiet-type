"""Tests for make_update_manifest.py. Run: python -m unittest scripts/test_make_update_manifest.py"""

import base64
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import make_update_manifest as m  # noqa: E402


def minisign_text(comment: str, algo: bytes, key_id: bytes, body: bytes) -> str:
    """Builds a key or signature in the format the Tauri signer writes: base64 of two text lines."""
    line2 = base64.b64encode(algo + key_id + body).decode()
    return base64.b64encode(f"untrusted comment: {comment}\n{line2}\n".encode()).decode()


KEY_A = b"\x01\x02\x03\x04\x05\x06\x07\x08"
KEY_B = b"\x09\x09\x09\x09\x09\x09\x09\x09"


class ManifestTests(unittest.TestCase):
    def test_manifest_points_both_windows_entries_at_the_setup_exe(self):
        manifest = m.build_manifest("0.10.3", "Bug fixes", "SIG", "2026-12-04T10:00:00Z")
        url = "https://github.com/musahyderr/quiet-type/releases/download/v0.10.3/QuietType-0.10.3-x64-setup.exe"
        self.assertEqual(manifest["version"], "0.10.3")
        self.assertEqual(manifest["notes"], "Bug fixes")
        self.assertEqual(manifest["pub_date"], "2026-12-04T10:00:00Z")
        self.assertEqual(set(manifest["platforms"]), {"windows-x86_64", "windows-x86_64-nsis"})
        for entry in manifest["platforms"].values():
            self.assertEqual(entry, {"signature": "SIG", "url": url})

    def test_asset_name_matches_existing_release_naming(self):
        self.assertEqual(m.asset_name("0.10.3"), "QuietType-0.10.3-x64-setup.exe")


class KeyIdTests(unittest.TestCase):
    def test_key_id_of_public_key_and_signature_match_when_same_key(self):
        pub = minisign_text("minisign public key: X", b"Ed", KEY_A, b"P" * 32)
        sig = minisign_text("signature from tauri secret key", b"ED", KEY_A, b"S" * 64)
        self.assertEqual(m.key_id(pub), m.key_id(sig))

    def test_key_id_differs_for_a_different_key(self):
        pub = minisign_text("minisign public key: X", b"Ed", KEY_A, b"P" * 32)
        sig = minisign_text("signature from tauri secret key", b"ED", KEY_B, b"S" * 64)
        self.assertNotEqual(m.key_id(pub), m.key_id(sig))

    def test_key_id_rejects_garbage(self):
        with self.assertRaises(m.ReleaseError):
            m.key_id("not a key")


class InstallerChecks(unittest.TestCase):
    def test_refuses_msi(self):
        with self.assertRaises(m.ReleaseError):
            m.check_installer_name(Path("Quiet Type_0.10.3_x64_en-US.msi"), "0.10.3")

    def test_refuses_installer_of_another_version(self):
        with self.assertRaises(m.ReleaseError):
            m.check_installer_name(Path("Quiet Type_0.10.2_x64-setup.exe"), "0.10.3")

    def test_accepts_local_build_name(self):
        m.check_installer_name(Path("Quiet Type_0.10.3_x64-setup.exe"), "0.10.3")

    def test_refuses_empty_public_key(self):
        with self.assertRaises(m.ReleaseError):
            m.require_pubkey({"plugins": {"updater": {"pubkey": ""}}})


if __name__ == "__main__":
    unittest.main()
