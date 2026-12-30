import json, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel
lang, *files = sys.argv[1:]  # then pairs: sound file, words file
try:
    model = WhisperModel("small.en" if lang == "en" else "small", device="cpu", compute_type="int8")  # "small" downloads once, about 480 MB
except Exception as e:
    print(type(e).__name__, file=sys.stderr); sys.exit(3)  # timeline.js explains it
for src, out in zip(files[::2], files[1::2]):
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], stdout=subprocess.PIPE, check=True).stdout
    audio = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    segs, _ = model.transcribe(audio, language=lang, word_timestamps=True, vad_filter=True)
    words = [dict(word=w.word.strip(), start=round(float(w.start), 3), end=round(float(w.end), 3)) for s in segs for w in (s.words or []) if w.word.strip()]
    joined = []
    for w in words:  # "psycho" + "-oncologist" is one word
        if joined and w["word"].startswith("-") and len(w["word"]) > 1: joined[-1].update(word=joined[-1]["word"] + w["word"], end=w["end"])
        else: joined.append(w)
    json.dump(joined, open(out, "w"), ensure_ascii=False)
