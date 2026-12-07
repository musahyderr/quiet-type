"""Turn one Main Branch Build run into trust.json (a summary of every proof check).

    python scripts/write_trust_json.py JOBS.json ARTIFACTS_DIR OUT.json
"""

import datetime
import hashlib
import json
import os
import sys
from pathlib import Path

jobs = []
for chunk in Path(sys.argv[1]).read_text().replace("}{", "}\n{").splitlines():
    if chunk.strip():
        jobs += json.loads(chunk).get("jobs", [])
art = Path(sys.argv[2])


def job(match: str) -> str:
    """The result of the jobs whose name contains `match`: success only if all of them succeeded."""
    found = [j["conclusion"] or j["status"] for j in jobs if match in j["name"]]
    if not found:
        return "missing"
    bad = [r for r in found if r != "success"]
    return bad[0] if bad else "success"


def read(path: Path) -> dict:
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


checks = read(art / "proof-checks" / "checks.json")
offline = read(art / "offline-proof" / "offline.json")
network = read(art / "proof-checks" / "network.json")
ok = lambda v: "passed" if v == "success" else ("not run" if v in ("missing", "skipped", "cancelled", "") else "failed")

downloads = []
for f in sorted(art.rglob("*")):
    if f.is_file() and f.suffix.lower() in (".exe", ".msi", ".dmg", ".deb", ".rpm", ".appimage"):
        downloads.append({"file": f.name, "bytes": f.stat().st_size, "sha256": hashlib.sha256(f.read_bytes()).hexdigest()})

version = json.loads(Path("src-tauri/tauri.conf.json").read_text())["version"]
trust = {
    "version": version,
    "commit": os.environ.get("GITHUB_SHA", "")[:12],
    "checked_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    "run": f"{os.environ.get('GITHUB_SERVER_URL', '')}/{os.environ.get('GITHUB_REPOSITORY', '')}/actions/runs/{os.environ.get('GITHUB_RUN_ID', '')}",
    "checks": [
        {"id": "offline", "name": "Works with the internet blocked", "result": ok(job("offline-proof")),
         "detail": f"Recognised {offline.get('words', 0)} of 6 test words with the app's internet blocked." if offline else ""},
        {"id": "hosts", "name": "Only listed internet addresses in the code", "result": ok(checks.get("hosts", ""))},
        {"id": "windows", "name": "Windows installer installs and starts", "result": ok(job("windows-latest"))},
        {"id": "mac", "name": "Mac app builds and starts", "result": ok(job("macos"))},
        {"id": "linux", "name": "Linux packages build and start", "result": ok(job("ubuntu-2"))},
        {"id": "licences", "name": "Every library has a permissive licence", "result": ok(checks.get("licences", ""))},
        {"id": "advisories", "name": "No known security holes in engine libraries", "result": ok(checks.get("advisories", ""))},
        {"id": "npm", "name": "No known high-risk holes in interface libraries that ship", "result": ok(checks.get("npm", ""))},
    ],
    "downloads": downloads,
    "network": network.get("hosts", {}),
}
Path(sys.argv[3]).write_text(json.dumps(trust, indent=2))
