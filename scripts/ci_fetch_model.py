"""Download one catalog model into the Hugging Face cache (HF_HOME) at its pinned
revision and print the app's model id. Used by the offline proof check in CI.

    python scripts/ci_fetch_model.py whisper-tiny.en
"""

import json
import sys
from pathlib import Path

from huggingface_hub import hf_hub_download

ROOT = Path(__file__).resolve().parent.parent
catalog = json.loads((ROOT / "src-tauri/src/catalog/catalog.json").read_text(encoding="utf-8"))
model = next(m for m in catalog["models"] if m["id"] == sys.argv[1])
filename = model["files"][model["quant"]]["filename"]
hf_hub_download(model["repository"], filename, revision=model["revision"])
print(f"{model['repository']}/{filename}")
