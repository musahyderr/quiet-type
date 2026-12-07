"""Tests for make_update_manifest.py. Run: python -m unittest scripts/test_make_update_manifest.py"""

import base64
import io
import plistlib
import struct
import sys
import tarfile
import tempfile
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


ARM64 = 0x0100000C
X86_64 = 0x01000007


def make_mac_update(folder: Path, name: str, version: str = "0.10.3", cpu: int | None = ARM64,
                    head: bytes | None = None, extra_top: str | None = None) -> Path:
    """Writes a .app.tar.gz shaped like the cloud build's: one .app with Info.plist and a program."""
    path = folder / name
    plist = plistlib.dumps({"CFBundleShortVersionString": version, "CFBundleExecutable": "quiet-type"})
    program = head if head is not None else struct.pack("<II", 0xFEEDFACF, cpu) + b"\0" * 24
    with tarfile.open(path, "w:gz") as tar:
        for inner, data in [("Quiet Type.app/Contents/Info.plist", plist),
                            ("Quiet Type.app/Contents/MacOS/quiet-type", program)]:
            info = tarfile.TarInfo(inner)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
        if extra_top:
            info = tarfile.TarInfo(extra_top)
            info.size = 1
            tar.addfile(info, io.BytesIO(b"x"))
    return path


class MacManifestTests(unittest.TestCase):
    def test_mac_entries_point_at_their_update_files(self):
        manifest = m.build_manifest("0.10.3", "", "WIN", "2026-12-04T10:00:00Z",
                                    {"aarch64": "ARM", "x86_64": "INTEL"})
        base = "https://github.com/musahyderr/quiet-type/releases/download/v0.10.3/"
        p = manifest["platforms"]
        self.assertEqual(set(p), {"windows-x86_64", "windows-x86_64-nsis", "darwin-aarch64", "darwin-x86_64"})
        self.assertEqual(p["darwin-aarch64"],
                         {"signature": "ARM", "url": base + "QuietType-0.10.3-mac-apple-silicon.app.tar.gz"})
        self.assertEqual(p["darwin-x86_64"],
                         {"signature": "INTEL", "url": base + "QuietType-0.10.3-mac-intel.app.tar.gz"})
        self.assertEqual(p["windows-x86_64"]["signature"], "WIN")

    def test_only_given_macs_are_listed(self):
        manifest = m.build_manifest("0.10.3", "", "WIN", "t", {"x86_64": "INTEL"})
        self.assertIn("darwin-x86_64", manifest["platforms"])
        self.assertNotIn("darwin-aarch64", manifest["platforms"])

    def test_download_names(self):
        self.assertEqual(m.mac_dmg_name("0.10.3", "aarch64"), "QuietType-0.10.3-mac-apple-silicon.dmg")
        self.assertEqual(m.mac_dmg_name("0.10.3", "x86_64"), "QuietType-0.10.3-mac-intel.dmg")


class MacFileChecks(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_reads_kind_of_mac_from_the_program(self):
        arm = make_mac_update(self.dir, "a.app.tar.gz", cpu=ARM64)
        intel = make_mac_update(self.dir, "b.app.tar.gz", cpu=X86_64)
        self.assertEqual(m.inspect_mac_update(arm, "0.10.3").arch, "aarch64")
        self.assertEqual(m.inspect_mac_update(intel, "0.10.3").arch, "x86_64")

    def test_refuses_update_of_another_version(self):
        old = make_mac_update(self.dir, "a.app.tar.gz", version="0.10.2")
        with self.assertRaisesRegex(m.ReleaseError, "0.10.2"):
            m.inspect_mac_update(old, "0.10.3")

    def test_refuses_universal_and_non_mac_programs(self):
        fat = make_mac_update(self.dir, "a.app.tar.gz", head=b"\xca\xfe\xba\xbe" + b"\0" * 28)
        exe = make_mac_update(self.dir, "b.app.tar.gz", head=b"MZ" + b"\0" * 30)
        for f in (fat, exe):
            with self.assertRaises(m.ReleaseError):
                m.inspect_mac_update(f, "0.10.3")

    def test_refuses_wrong_shapes(self):
        two_tops = make_mac_update(self.dir, "a.app.tar.gz", extra_top="other.txt")
        not_tar = self.dir / "c.app.tar.gz"
        not_tar.write_bytes(b"not a tar")
        dmg = self.dir / "Quiet Type_0.10.3_aarch64.dmg"
        dmg.write_bytes(b"x")
        for f in (two_tops, not_tar, dmg):
            with self.assertRaises(m.ReleaseError):
                m.inspect_mac_update(f, "0.10.3")

    def test_dmg_kind_and_version_from_its_name(self):
        self.assertEqual(m.inspect_dmg(Path("Quiet Type_0.10.3_aarch64.dmg"), "0.10.3").arch, "aarch64")
        self.assertEqual(m.inspect_dmg(Path("Quiet Type_0.10.3_x64.dmg"), "0.10.3").arch, "x86_64")
        with self.assertRaises(m.ReleaseError):
            m.inspect_dmg(Path("Quiet Type_0.10.2_x64.dmg"), "0.10.3")
        with self.assertRaises(m.ReleaseError):
            m.inspect_dmg(Path("Quiet Type_0.10.3.dmg"), "0.10.3")

    def test_refuses_two_files_for_the_same_mac(self):
        a = m.MacFile(Path("a.app.tar.gz"), "aarch64")
        b = m.MacFile(Path("b.app.tar.gz"), "aarch64")
        with self.assertRaises(m.ReleaseError):
            m.one_per_kind([a, b], "update files")
        m.one_per_kind([a, m.MacFile(Path("c.app.tar.gz"), "x86_64")], "update files")


class LinuxTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def elf(self, name: str, machine: int) -> Path:
        p = self.dir / name
        p.write_bytes(b"\x7fELF" + b"\0" * 14 + struct.pack("<H", machine) + b"\0" * 40)
        return p

    def test_manifest_has_linux_entry_pointing_at_the_appimage(self):
        manifest = m.build_manifest("0.10.3", "", "WIN", "t", None, "LIN")
        self.assertEqual(manifest["platforms"]["linux-x86_64"], {
            "signature": "LIN",
            "url": "https://github.com/musahyderr/quiet-type/releases/download/v0.10.3/QuietType-0.10.3-linux-x86_64.AppImage",
        })
        self.assertNotIn("linux-x86_64", m.build_manifest("0.10.3", "", "WIN", "t")["platforms"])

    def test_accepts_x86_64_appimage_and_deb(self):
        m.check_linux_file(self.elf("Quiet Type_0.10.3_amd64.AppImage", 0x3E), "0.10.3", ".AppImage")
        deb = self.dir / "Quiet Type_0.10.3_amd64.deb"
        deb.write_bytes(b"!<arch>\n")
        m.check_linux_file(deb, "0.10.3", ".deb")

    def test_refuses_wrong_version_arm_or_wrong_file(self):
        with self.assertRaises(m.ReleaseError):
            m.check_linux_file(self.elf("Quiet Type_0.10.2_amd64.AppImage", 0x3E), "0.10.3", ".AppImage")
        with self.assertRaises(m.ReleaseError):
            m.check_linux_file(self.elf("Quiet Type_0.10.3_aarch64.AppImage", 0xB7), "0.10.3", ".AppImage")
        with self.assertRaises(m.ReleaseError):
            m.check_linux_file(self.elf("Quiet Type_0.10.3_amd64.AppImage", 0xB7), "0.10.3", ".AppImage")
        with self.assertRaises(m.ReleaseError):
            m.check_linux_file(self.elf("Quiet Type_0.10.3_amd64.deb", 0x3E), "0.10.3", ".AppImage")


if __name__ == "__main__":
    unittest.main()
