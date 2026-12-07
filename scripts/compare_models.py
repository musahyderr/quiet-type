"""Compares speech models on your own voice clips, on this computer.

    python scripts/compare_models.py --clips "D:\\qt-clips"

Put short clips in one folder, each with a text file of exactly what you said:

    en-1.wav  en-1.txt      English
    hi-1.wav  hi-1.txt      Hindi (answer in Devanagari)
    ur-1.wav  ur-1.txt      Urdu (answer in Urdu script)
    mix-1.wav mix-1.txt     Hinglish (answer typed the way you'd want it typed)

Clips may be .wav, .m4a, .mp3, .ogg or .webm; anything that isn't 16 kHz mono WAV is converted
with ffmpeg first.

What it does:
  1. Makes a separate, portable copy of your installed Quiet Type in the work folder (a `portable`
     marker keeps all its settings and models in work\\app\\Data). Your real Quiet Type, its
     settings and history are never touched.
  2. Downloads each model's file once, at the version pinned in the app's model list, and checks
     its SHA-256 before using it.
  3. Runs every clip through every model that knows the clip's language, using the app's own
     command line (`quiet-type -f clip.wav --model ... --json`), and records the time and the
     memory.
  4. Scores the text against your answer: word error rate (WER) and character error rate (CER),
     ignoring capitals and punctuation. Lower is better.
  5. Writes results.md (a summary table) and results.csv (every clip) in the work folder.

It measures whole clips. How fast the first word shows while you talk (streaming) can't be
measured this way; judge that by trying the model live in the app.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.request
import wave
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "src-tauri" / "src" / "catalog" / "catalog.json"

DEFAULT_MODELS = [
    "parakeet-tdt-0.6b-v3",  # today's English model
    "whisper-small",  # today's Hindi/Urdu model
    "nemotron-3.5-asr-streaming-0.6b",  # candidate (OpenMDW-1.1, not offered yet)
    "parakeet-unified-en-0.6b",  # streaming English, CC-BY-4.0
    "Qwen3-ASR-0.6B",  # Hindi / Hinglish candidate
    "whisper-large-v3-turbo",  # better Urdu and Hindi, slower
    "moonshine-streaming-small",  # tiny, fast English
]

# Clip name prefix -> (language code for the model list, language the app is set to).
LANGUAGES = {
    "en": ("en", "en"),
    "hi": ("hi", "hi"),
    "ur": ("ur", "ur"),
    "mix": ("hi", "auto"),  # Hinglish: models that know Hindi, language left to the model
}
AUDIO_TYPES = (".wav", ".m4a", ".mp3", ".ogg", ".webm", ".flac")
PORTABLE_MARKER = "Handy Portable Mode"
RUN_TIMEOUT_S = 900


class TestError(Exception):
    pass


# ---------- scoring ----------


def normalize(text: str) -> list[str]:
    """Words for scoring: lowercase, Unicode-normalised, punctuation and symbols removed."""
    text = unicodedata.normalize("NFC", text).lower()
    kept = "".join(" " if unicodedata.category(c)[0] in "PS" else c for c in text)
    return kept.split()


def edit_distance(ref: list, hyp: list) -> int:
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i] + [0] * len(hyp)
        for j, h in enumerate(hyp, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h))
        prev = cur
    return prev[-1]


def wer(reference: str, hypothesis: str) -> float:
    ref, hyp = normalize(reference), normalize(hypothesis)
    if not ref:
        return 0.0 if not hyp else 1.0
    return edit_distance(ref, hyp) / len(ref)


def cer(reference: str, hypothesis: str) -> float:
    ref, hyp = list("".join(normalize(reference))), list("".join(normalize(hypothesis)))
    if not ref:
        return 0.0 if not hyp else 1.0
    return edit_distance(ref, hyp) / len(ref)


# ---------- clips ----------


@dataclass
class Clip:
    name: str
    audio: Path
    answer: str
    group: str  # en, hi, ur, mix


def clip_group(name: str) -> str | None:
    head = name.replace("_", "-").split("-")[0].lower()
    return head if head in LANGUAGES else None


def find_clips(folder: Path) -> list[Clip]:
    clips, problems = [], []
    for audio in sorted(folder.iterdir()):
        if audio.suffix.lower() not in AUDIO_TYPES:
            continue
        group = clip_group(audio.stem)
        answer = audio.with_suffix(".txt")
        if group is None:
            problems.append(f"{audio.name}: name must start with en-, hi-, ur- or mix-")
        elif not answer.is_file():
            problems.append(f"{audio.name}: no {answer.name} with what you said")
        else:
            clips.append(Clip(audio.stem, audio, answer.read_text(encoding="utf-8-sig").strip(), group))
    if problems:
        raise TestError("Some clips can't be used:\n  " + "\n  ".join(problems))
    if not clips:
        raise TestError(f"No clips found in {folder}.")
    return clips


def is_app_wav(path: Path) -> bool:
    if path.suffix.lower() != ".wav":
        return False
    try:
        with wave.open(str(path), "rb") as w:
            return w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2
    except (wave.Error, EOFError):
        return False


def prepare_audio(clip: Clip, out_dir: Path) -> Path:
    if is_app_wav(clip.audio):
        return clip.audio
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise TestError(f"{clip.audio.name} needs converting to 16 kHz WAV, but ffmpeg isn't installed.")
    out = out_dir / f"{clip.name}.wav"
    if not out.exists() or out.stat().st_mtime < clip.audio.stat().st_mtime:
        r = subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(clip.audio), "-ar", "16000", "-ac", "1",
             "-sample_fmt", "s16", str(out)],
        )
        if r.returncode != 0 or not is_app_wav(out):
            raise TestError(f"ffmpeg couldn't convert {clip.audio.name}.")
    return out


# ---------- models ----------


@dataclass
class Model:
    id: str
    name: str
    repository: str
    revision: str
    filename: str
    size: int
    sha256: str
    license: str
    languages: set[str] = field(default_factory=set)

    def knows(self, lang: str) -> bool:
        return lang in self.languages


def load_models(ids: list[str], catalog: dict) -> list[Model]:
    by_id = {m["id"]: m for m in catalog["models"]}
    missing = [i for i in ids if i not in by_id]
    if missing:
        raise TestError(f"Not in the app's model list: {', '.join(missing)}")
    out = []
    for i in ids:
        m = by_id[i]
        f = m["files"][m["quant"]]
        langs = {lang.split("-")[0].lower() for lang in m.get("languages", [])}
        out.append(Model(i, m["name"], m["repository"], m["revision"], f["filename"], f["size"],
                         f["sha256"].lower(), m.get("license") or "?", langs))
    return out


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def download(model: Model, models_dir: Path) -> Path:
    """Fetches the model file at its pinned revision, refusing it if the SHA-256 differs."""
    target = models_dir / model.filename
    if target.exists() and target.stat().st_size == model.size:
        return target
    url = f"https://huggingface.co/{model.repository}/resolve/{model.revision}/{model.filename}"
    part = target.with_suffix(target.suffix + ".download")
    print(f"  downloading {model.filename} ({model.size / 1e6:.0f} MB)...", flush=True)
    req = urllib.request.Request(url, headers={"User-Agent": "quiet-type-model-test"})
    h = hashlib.sha256()
    with urllib.request.urlopen(req, timeout=60) as r, open(part, "wb") as f:
        while block := r.read(1 << 20):
            f.write(block)
            h.update(block)
    if h.hexdigest() != model.sha256:
        part.unlink(missing_ok=True)
        raise TestError(f"{model.filename} doesn't match the fingerprint in the model list; not used.")
    part.replace(target)
    return target


# ---------- the portable app copy ----------


def prepare_app(installed: Path, app_dir: Path) -> Path:
    exe_name = "quiet-type.exe" if os.name == "nt" else "quiet-type"
    src = installed / exe_name
    if not src.is_file():
        raise TestError(f"Quiet Type isn't installed at {installed} (no {exe_name}). Pass --app.")
    exe = app_dir / exe_name
    if not exe.exists() or exe.stat().st_mtime < src.stat().st_mtime:
        print(f"Copying Quiet Type from {installed} into {app_dir} (portable test copy)...")
        shutil.copytree(installed, app_dir, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("uninstall.exe", "Data"))
    (app_dir / "portable").write_text(PORTABLE_MARKER, encoding="utf-8")
    (app_dir / "Data" / "models").mkdir(parents=True, exist_ok=True)
    return exe


def run_app(exe: Path, args: list[str]) -> tuple[subprocess.CompletedProcess, int]:
    """Runs the test copy; returns the result and its peak memory in bytes (0 if unknown).

    The app loads the model in a worker process of its own, so on Windows the run is put in a job
    object and the job's peak covers the app and every process it starts.
    """
    p = subprocess.Popen([str(exe), *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         text=True, encoding="utf-8", errors="replace")
    job = MemoryJob.attach(p)
    try:
        out, err = p.communicate(timeout=RUN_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        p.kill()
        out, err = p.communicate()
        err += f"\n(stopped after {RUN_TIMEOUT_S} s)"
    peak = job.peak() if job else 0
    return subprocess.CompletedProcess(p.args, p.returncode, out, err), peak


class MemoryJob:
    """A Windows job object that records the peak memory of a process and its children."""

    def __init__(self, kernel32, handle):
        self.kernel32, self.handle = kernel32, handle

    @classmethod
    def attach(cls, p: subprocess.Popen) -> "MemoryJob | None":
        if os.name != "nt":
            return None  # not measured outside Windows
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CreateJobObjectW.restype = wintypes.HANDLE
        kernel32.CreateJobObjectW.argtypes = [wintypes.LPVOID, wintypes.LPCWSTR]
        kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        handle = kernel32.CreateJobObjectW(None, None)
        if not handle:
            return None
        if not kernel32.AssignProcessToJobObject(handle, int(p._handle)):  # type: ignore[attr-defined]
            kernel32.CloseHandle(wintypes.HANDLE(handle))
            return None
        return cls(kernel32, handle)

    def peak(self) -> int:
        import ctypes
        from ctypes import wintypes

        class IoCounters(ctypes.Structure):
            _fields_ = [(n, ctypes.c_ulonglong) for n in (
                "ReadOps", "WriteOps", "OtherOps", "ReadBytes", "WriteBytes", "OtherBytes")]

        class BasicLimits(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_longlong),
                        ("PerJobUserTimeLimit", ctypes.c_longlong),
                        ("LimitFlags", wintypes.DWORD),
                        ("MinimumWorkingSetSize", ctypes.c_size_t),
                        ("MaximumWorkingSetSize", ctypes.c_size_t),
                        ("ActiveProcessLimit", wintypes.DWORD),
                        ("Affinity", ctypes.c_size_t),
                        ("PriorityClass", wintypes.DWORD),
                        ("SchedulingClass", wintypes.DWORD)]

        class ExtendedLimits(ctypes.Structure):
            _fields_ = [("Basic", BasicLimits), ("Io", IoCounters),
                        ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                        ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t)]

        info = ExtendedLimits()
        query = self.kernel32.QueryInformationJobObject
        query.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, wintypes.LPVOID]
        ok = query(self.handle, 9, ctypes.byref(info), ctypes.sizeof(info), None)  # 9 = extended limits
        self.kernel32.CloseHandle(wintypes.HANDLE(self.handle))
        return int(info.PeakJobMemoryUsed) if ok else 0


def installed_ids(exe: Path) -> dict[str, str]:
    """Model file name -> the id the app gives it, for every model file it can see."""
    r, _ = run_app(exe, ["--list-models", "--json"])
    if r.returncode != 0:
        raise TestError(f"The test copy didn't start:\n{r.stderr[-2000:]}")
    start = r.stdout.find("[")
    models = json.loads(r.stdout[start:]) if start >= 0 else []
    return {m["filename"]: m["id"] for m in models if m.get("is_downloaded") and m.get("filename")}


def set_language(data_dir: Path, language: str) -> None:
    """Sets the language in the test copy's own settings (never your real ones)."""
    store = data_dir / "settings_store.json"
    data = json.loads(store.read_text(encoding="utf-8")) if store.exists() else {}
    data.setdefault("settings", {})["selected_language"] = language
    store.write_text(json.dumps(data, indent=2), encoding="utf-8")


# ---------- results ----------


@dataclass
class Result:
    model: str
    clip: str
    group: str
    wer: float | None = None
    cer: float | None = None
    seconds: float | None = None
    audio_seconds: float | None = None
    load_seconds: float | None = None
    peak_mb: float | None = None
    text: str = ""
    error: str = ""


def summarize(results: list[Result], models: list[Model], groups: list[str]) -> str:
    def avg(values: list[float]) -> str:
        return f"{100 * sum(values) / len(values):.1f}%" if values else "–"

    lines = ["# Model test results", "",
             "Word error rate per language (lower is better; – = model doesn't know that language).", ""]
    head = ["Model", "Licence"] + [g for g in groups] + ["Speed (x real time)", "Load (s)", "Model file (MB)", "Working memory (MB)"]
    lines += ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    for m in models:
        rs = [r for r in results if r.model == m.id and not r.error]
        row = [m.id, m.license]
        for g in groups:
            row.append(avg([r.wer for r in rs if r.group == g and r.wer is not None]))
        speed = [r.audio_seconds / r.seconds for r in rs if r.seconds and r.audio_seconds]
        loads = [r.load_seconds for r in rs if r.load_seconds is not None]
        mems = [r.peak_mb for r in rs if r.peak_mb]
        row.append(f"{sum(speed) / len(speed):.1f}" if speed else "–")
        row.append(f"{sum(loads) / len(loads):.1f}" if loads else "–")
        row.append(f"{m.size / 1e6:.0f}")
        row.append(f"{max(mems):.0f}" if mems else "–")
        lines.append("| " + " | ".join(row) + " |")
    errors = [r for r in results if r.error]
    if errors:
        lines += ["", "## Runs that failed", ""] + [f"- {r.model} on {r.clip}: {r.error}" for r in errors]
    lines += ["", "Speed: how many seconds of speech it handles per second (above 1 = faster than you talk).",
              "Working memory: the most memory Quiet Type and its worker took on top of the model file, which"
              " is read from disk as needed (Windows only). RAM needed is roughly the two added together.",
              "Hinglish (mix) is scored against your answer as typed, so a model that writes Hindi words in",
              "Devanagari scores badly if you typed them in Roman letters. Read the transcripts in results.csv."]
    return "\n".join(lines) + "\n"


def write_csv(results: list[Result], path: Path) -> None:
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["model", "clip", "language", "wer", "cer", "seconds", "audio_seconds",
                    "load_seconds", "peak_mb", "text", "error"])
        for r in results:
            w.writerow([r.model, r.clip, r.group,
                        "" if r.wer is None else f"{r.wer:.4f}", "" if r.cer is None else f"{r.cer:.4f}",
                        "" if r.seconds is None else f"{r.seconds:.2f}",
                        "" if r.audio_seconds is None else f"{r.audio_seconds:.2f}",
                        "" if r.load_seconds is None else f"{r.load_seconds:.2f}",
                        "" if r.peak_mb is None else f"{r.peak_mb:.0f}", r.text, r.error])


# ---------- main ----------


def default_work() -> Path:
    return Path("D:/qt-model-test") if Path("D:/").exists() else Path.home() / "qt-model-test"


def default_app() -> Path:
    if os.name == "nt":
        return Path(os.environ.get("LOCALAPPDATA", "")) / "Quiet Type"
    return Path("/Applications/Quiet Type.app/Contents/MacOS")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--clips", type=Path, required=True, help="Folder with your clips and answers")
    parser.add_argument("--work", type=Path, default=default_work(), help="Where the test copy, models and results go")
    parser.add_argument("--app", type=Path, default=default_app(), help="Folder of the installed Quiet Type")
    parser.add_argument("--models", default=",".join(DEFAULT_MODELS), help="Comma-separated model ids")
    args = parser.parse_args()
    try:
        clips = find_clips(args.clips.resolve())
        catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
        models = load_models([m.strip() for m in args.models.split(",") if m.strip()], catalog)
        work = args.work.resolve()
        if work == args.clips.resolve() or ROOT in work.parents or work == ROOT:
            raise TestError("Use a work folder outside the repo and apart from your clips.")
        exe = prepare_app(args.app, work / "app")
        data = work / "app" / "Data"
        for m in models:
            download(m, data / "models")
        ids = installed_ids(exe)
        audio_dir = work / "clips-16k"
        audio_dir.mkdir(parents=True, exist_ok=True)
        audio = {c.name: prepare_audio(c, audio_dir) for c in clips}
    except (TestError, OSError) as e:
        print(f"Stopped: {e}", file=sys.stderr)
        return 1

    results: list[Result] = []
    groups = [g for g in LANGUAGES if any(c.group == g for c in clips)]
    for g in groups:
        lang, app_language = LANGUAGES[g]
        set_language(data, app_language)
        for m in models:
            if not m.knows(lang):
                continue
            model_id = ids.get(m.filename)
            for c in [c for c in clips if c.group == g]:
                r = Result(m.id, c.name, g)
                if not model_id:
                    r.error = "the test copy doesn't see this model file"
                    results.append(r)
                    continue
                print(f"{m.id:34} {c.name:12}", end=" ", flush=True)
                started = time.monotonic()
                proc, peak = run_app(exe, ["-f", str(audio[c.name]), "--model", model_id, "--json"])
                line = next((ln for ln in reversed(proc.stdout.splitlines()) if ln.startswith("{")), "")
                if proc.returncode != 0 or not line:
                    r.error = (proc.stderr.strip().splitlines() or ["failed"])[-1][:300]
                    print("failed")
                else:
                    out = json.loads(line)
                    r.text = out.get("text", "")
                    r.wer, r.cer = wer(c.answer, r.text), cer(c.answer, r.text)
                    r.seconds = out.get("best_ms", 0) / 1000 or (time.monotonic() - started)
                    r.audio_seconds = out.get("audio_secs")
                    r.load_seconds = out.get("load_ms", 0) / 1000
                    r.peak_mb = peak / 1e6 if peak else None
                    print(f"WER {100 * r.wer:5.1f}%  {r.seconds:5.1f}s")
                results.append(r)

    summary = summarize(results, models, groups)
    (work / "results.md").write_text(summary, encoding="utf-8")
    write_csv(results, work / "results.csv")
    print("\n" + summary)
    print(f"Saved {work / 'results.md'} and {work / 'results.csv'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
