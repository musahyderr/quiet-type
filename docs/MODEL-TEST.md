# Testing speech models on your own voice

`scripts/compare_models.py` runs your own short recordings through several speech models and
gives a table of how many words each got wrong, how fast it was and how much memory it used. It
uses a separate copy of the installed Quiet Type, so your real settings, models and history are
never touched. Your recordings stay on your computer; never put them in this repo.

## 1. Record about 12 clips

Make a folder outside the repo, for example `D:\qt-clips`. Record each clip with any voice
recorder (Windows Voice Recorder, your phone, Audacity). Speak the way you normally dictate:
normal speed, your usual room, your usual microphone.

| Clips | Name                      | What to say                                   |
| ----- | ------------------------- | --------------------------------------------- |
| 3     | `en-1`, `en-2`, `en-3`    | English sentences, 5–15 seconds each          |
| 3     | `hi-1`, `hi-2`, `hi-3`    | Hindi                                         |
| 3     | `ur-1`, `ur-2`, `ur-3`    | Urdu                                          |
| 3     | `mix-1`, `mix-2`, `mix-3` | Hinglish, the way you'd mix them in a message |

Mix it up: a short message, a longer sentence with a name or a number, something technical.

Next to each recording, make a text file with the same name (`en-1.txt` next to `en-1.wav`)
holding exactly what you said:

- English: plain text.
- Hindi: in Devanagari.
- Urdu: in Urdu script.
- Hinglish: type it the way you'd want Quiet Type to type it.

Save the text files as UTF-8 (Notepad does this by default). Recordings can be `.wav`, `.m4a`,
`.mp3`, `.ogg`, `.webm` or `.flac`; anything that isn't 16 kHz mono WAV is converted with ffmpeg,
which has to be installed for that.

## 2. Run it

Quiet Type must be installed. In the repo folder:

```powershell
python scripts/compare_models.py --clips "D:\qt-clips"
```

The first run downloads each model once (about 5 GB for the default seven), at the exact version
pinned in the app's model list, and checks its fingerprint. Everything goes in `D:\qt-model-test`
(change it with `--work`). To test only some models:

```powershell
python scripts/compare_models.py --clips "D:\qt-clips" --models whisper-small,Qwen3-ASR-0.6B
```

## 3. Read the results

`results.md` has one row per model: the word error rate per language (lower is better), speed
("x real time": above 1 means faster than you talk), load time, the model file's size, and working memory: what Quiet Type needs on top of
the model file, measured on Windows only. A dash means the model doesn't know that language, so it
wasn't tried.

`results.csv` has every clip with the model's exact text. Read it for Hinglish especially: a model
that writes Hindi words in Devanagari when you typed them in Roman letters gets a bad score even if
it heard you perfectly.

Whole clips only: how quickly the first words appear while you're still talking can't be measured
this way. Try the best one or two live in the app for that.

Delete `D:\qt-model-test` when you're done to get the space back.
