"""Quiet Type proof check: every internet address in the app's code must be listed,
with a reason, in security/network-allowlist.json.

    python scripts/check_network_hosts.py [--json OUT]

Exits 1 if the code contains an address that is not in the list (or the list names an
address the code no longer has, so the published list stays exact).
"""

import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
URL = re.compile(r"[\"'`](?:https?|wss?)://([A-Za-z0-9.\-]+)")
SOURCES = ["src-tauri/src/**/*.rs", "src/**/*.ts", "src/**/*.tsx", "src-tauri/tauri.conf.json"]
SKIP = ("src/app-preview.html", "src/onboarding-mockup.html")


def scan() -> dict:
    found: dict[str, list[str]] = {}
    for pattern in SOURCES:
        for f in glob.glob(str(ROOT / pattern), recursive=True):
            rel = Path(f).relative_to(ROOT).as_posix()
            if rel.startswith(SKIP):
                continue
            for n, line in enumerate(Path(f).read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
                stripped = line.strip()
                if stripped.startswith(("//", "*", "/*", "#")):
                    continue  # comments are not connections
                for m in URL.finditer(line):
                    found.setdefault(m.group(1), []).append(f"{rel}:{n}")
    return found


def main() -> int:
    allow = json.loads((ROOT / "security/network-allowlist.json").read_text(encoding="utf-8"))["hosts"]
    found = scan()
    unknown = sorted(set(found) - set(allow))
    stale = sorted(set(allow) - set(found))
    for host in sorted(found):
        mark = "NEW " if host in unknown else "ok  "
        print(f"{mark}{host:36} {allow.get(host, {}).get('contacts', '?'):50} {found[host][0]}")
    if "--json" in sys.argv:
        out = sys.argv[sys.argv.index("--json") + 1]
        Path(out).write_text(json.dumps({"hosts": allow, "unknown": unknown, "stale": stale}, indent=2), encoding="utf-8")
    if unknown:
        print("\nFAIL: add these to security/network-allowlist.json with a reason, or remove them:", ", ".join(unknown))
    if stale:
        print("\nFAIL: the allowlist names addresses the code no longer has:", ", ".join(stale))
    return 1 if unknown or stale else 0


if __name__ == "__main__":
    sys.exit(main())
