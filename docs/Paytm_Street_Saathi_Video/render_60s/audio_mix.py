"""Schedule voice lines, synthesize music + SFX, mix to a 60s track, and write timeline.json."""
import json, wave, numpy as np

SR = 48000
TOTAL = 60.0
FPS = 30

def read_wav(p):
    with wave.open(p) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    return a

# (key, gap before, speaker, original, english subtitle)
SEQ = [
    ("l_call", 0.6, "Lakshmi", "ಆಲೂಗಡ್ಡೆ ತಗೊಳ್ಳಿ! ಬಾಳೆಹಣ್ಣು ತಗೊಳ್ಳಿ!", "Take potatoes! Take bananas!"),
    ("r_call", 0.7, "Ramesh", "आलू ले लो! केला ले लो!", "Take potatoes! Take bananas!"),
    ("l_left", 1.7, "Lakshmi", "ಇವತ್ತು ಎಷ್ಟು ಉಳಿದಿದೆ?", "How much is left today?"),
    ("r_left", 0.6, "Ramesh", "आज कितना बचा?", "How much did I save today?"),
    ("n1", 0.7, "Narrator", "", "Paytm sees the UPI payments. But cash costs and supplier dues stay invisible."),
    ("n3", 1.2, "Narrator", "", "Street Saathi asks one thing: speak your day, in your own language."),
    ("l_close", 0.6, "Lakshmi", "ಇವತ್ತು ಕ್ಯಾಶ್ ಮೂರು ಸಾವಿರ. ಪೇಟಿಎಂನಲ್ಲಿ ಸಾವಿರದ ಐನೂರು. ಗ್ಯಾಸ್‌ಗೆ ನಾಲ್ಕು ನೂರು ಕೊಡಬೇಕು.",
     "Today ₹3,000 in cash. ₹1,500 on Paytm. I need to pay ₹400 for gas."),
    ("n4", 0.8, "Narrator", "", "AI understands the voice. Code checks the maths."),
    ("l_step", 0.6, "Lakshmi", "ನಾಳೆಯ ಸಾಮಾನುಗಳಿಗೆ ಏಳು ನೂರು ರೂಪಾಯಿ ಬೇರೆ ಇಡಿ.", "Keep ₹700 aside for tomorrow’s stock."),
    ("r_credit", 0.9, "Ramesh", "बिक्री है, लेकिन पक्की आमदनी तो नहीं है।", "I have sales, but I don’t have a fixed income."),
    ("n6", 0.8, "Narrator", "", "Daily closes build a clearer cash-flow record."),
    ("n7", 0.6, "Narrator", "", "With consent, checked records go to a partner lender, who independently assesses and decides."),
    ("r_end", 0.9, "Ramesh", "अब हिसाब भी साफ़, अगला कदम भी साफ़!", "Now the accounts are clear, and the next step is clear!"),
    ("n8", 0.5, "Narrator", "", "Speak your day. See your cash flow."),
]

clips = {k: read_wav(f"audio/{k}.wav") for k, *_ in SEQ}
t = 0.0
events = []
for key, gap, spk, orig, sub in SEQ:
    t += gap
    d = len(clips[key]) / SR
    events.append(dict(key=key, start=round(t, 3), end=round(t + d, 3), speaker=spk, orig=orig, sub=sub))
    t += d
print("speech ends at", round(t, 2))
assert t < TOTAL - 1.2, "timeline too long"

N = int(SR * TOTAL)
voice = np.zeros(N, np.float32)
env_frames = {}
for e in events:
    a = clips[e["key"]]
    a = a / (np.abs(a).max() + 1e-9) * 0.85
    s = int(e["start"] * SR)
    voice[s:s + len(a)] += a[: N - s]
    # per-frame loudness for lip sync
    hop = SR // FPS
    nf = len(a) // hop + 1
    rms = np.array([np.sqrt(np.mean(a[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(nf)])
    rms = np.clip(rms / (rms.max() + 1e-9) * 1.4, 0, 1)
    e["env"] = [round(float(x), 3) for x in rms]

T = np.arange(N) / SR
rng = np.random.default_rng(7)

def at(sec):
    return int(sec * SR)

def add(buf, sig, sec, gain=1.0):
    s = at(sec)
    if s >= len(buf):
        return
    n = min(len(sig), len(buf) - s)
    buf[s:s + n] += sig[:n] * gain

def ev(k):
    return next(e for e in events if e["key"] == k)

# ---------------- instruments ----------------
def dha(dur=0.35):
    tt = np.arange(int(dur * SR)) / SR
    f = 55 + 70 * np.exp(-tt * 25)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 9)

def na(dur=0.18):
    tt = np.arange(int(dur * SR)) / SR
    tone = np.sin(2 * np.pi * 520 * tt) * 0.6 + np.sin(2 * np.pi * 1040 * tt) * 0.25
    noise = rng.standard_normal(len(tt)) * np.exp(-tt * 90) * 0.35
    return (tone * np.exp(-tt * 28) + noise)

def pluck(freq, dur=0.9, bright=0.5):
    n = int(dur * SR)
    p = int(SR / freq)
    buf = rng.uniform(-1, 1, p)
    out = np.zeros(n)
    for i in range(n):
        v = buf[i % p]
        out[i] = v
        buf[i % p] = 0.5 * (v + buf[(i + 1) % p]) * 0.996
    tt = np.arange(n) / SR
    return out * (1 - bright + bright * np.exp(-tt * 3))

def bell(freq, dur=1.2):
    tt = np.arange(int(dur * SR)) / SR
    s = np.sin(2 * np.pi * freq * tt) + 0.4 * np.sin(2 * np.pi * freq * 2.76 * tt) * np.exp(-tt * 6)
    return s * np.exp(-tt * 4)

def pad_chord(freqs, dur, att=0.6):
    tt = np.arange(int(dur * SR)) / SR
    s = sum(np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * f * 1.003 * tt + 1) + 0.2 * np.sin(2 * np.pi * 2 * f * tt)
            for f in freqs)
    envl = np.minimum(1, tt / att) * np.minimum(1, (dur - tt) / att)
    return s * envl / len(freqs)

def note(n):  # midi -> Hz
    return 440 * 2 ** ((n - 69) / 12)

music = np.zeros(N, np.float32)
sfx = np.zeros(N, np.float32)

scene2 = ev("r_call")["end"] + 0.35         # shutters
scene3 = ev("n3")["start"] - 0.5           # Saathi reveal
scene5 = ev("r_credit")["start"] - 0.5     # credit problem
scene6 = ev("n6")["start"] - 0.4
scene7 = ev("r_end")["start"] - 0.5

# 1) lively dholak groove for the hook
bpm = 104
beat = 60 / bpm
pattern = ["D", "n", "n", "D", "n", "D", "n", "n"]
tb = 0.0
i = 0
while tb < scene2:
    k = pattern[i % 8]
    add(music, dha() if k == "D" else na(), tb, 0.55 if k == "D" else 0.3)
    tb += beat / 2
    i += 1
for j, m in enumerate([62, 66, 69, 71, 69, 66, 64, 62, 66, 69, 74, 71]):
    if j * beat < scene2 - 0.3:
        add(music, pluck(note(m + 12), 0.7), j * beat + 0.05, 0.22)

# 2) problem: soft comic pause - sparse low plucks + pad
prog = [[50, 57, 62], [48, 55, 60], [46, 53, 58], [45, 52, 57]]
tt0 = scene2 + 0.4
ci = 0
while tt0 < scene3:
    d = min(3.0, scene3 - tt0 + 0.6)
    add(music, pad_chord([note(m) for m in prog[ci % 4]], d, 0.5), tt0, 0.10)
    add(music, pluck(note(prog[ci % 4][0] + 12), 1.2), tt0 + 0.1, 0.18)
    tt0 += 3.0
    ci += 1

# 3) product + credit: calm warm progression, gentle pulse
prog2 = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]
tt0 = scene3
ci = 0
while tt0 < scene7:
    d = min(2.4, scene7 - tt0 + 0.6)
    ch = prog2[ci % 4]
    add(music, pad_chord([note(m - 12) for m in ch], d + 0.4, 0.5), tt0, 0.12)
    for b in range(4):
        if tt0 + b * 0.6 < scene7:
            add(music, pluck(note(ch[b % 3] + 12), 0.6, 0.7), tt0 + b * 0.6, 0.10)
    tt0 += 2.4
    ci += 1

# 4) ending: warm resolution + light groove
tb = scene7
i = 0
while tb < TOTAL - 1.5:
    k = pattern[i % 8]
    add(music, dha() if k == "D" else na(), tb, 0.35 if k == "D" else 0.18)
    tb += beat / 2
    i += 1
add(music, pad_chord([note(m) for m in [60, 64, 67, 72]], TOTAL - scene7, 0.8), scene7, 0.16)
add(music, bell(note(84), 2.5), ev("n8")["start"], 0.2)
add(music, bell(note(79), 2.5), ev("n8")["start"] + 0.25, 0.15)

# ---------------- sfx ----------------
def pop():
    tt = np.arange(int(0.09 * SR)) / SR
    return np.sin(2 * np.pi * (900 - 5000 * tt) * tt) * np.exp(-tt * 45)

def paper():
    n = int(0.25 * SR)
    s = rng.standard_normal(n)
    s = np.convolve(s, np.ones(6) / 6, "same")
    tt = np.arange(n) / SR
    return s * np.exp(-tt * 14) * (0.6 + 0.4 * np.sin(2 * np.pi * 30 * tt))

def shutter(dur=1.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    s = rng.standard_normal(n) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 22 * tt)))
    s = np.convolve(s, np.ones(12) / 12, "same")
    s *= np.minimum(1, tt / 0.05) * np.minimum(1, (dur - tt) / 0.1)
    return np.concatenate([s, dha(0.4) * 1.3])

def coin():
    return bell(note(96), 0.4) * 0.6 + bell(note(100), 0.4) * 0.4

def chime():
    return np.concatenate([bell(note(81), 0.18)[: int(0.12 * SR)], bell(note(88), 1.0)])

def click():
    tt = np.arange(int(0.05 * SR)) / SR
    return rng.standard_normal(len(tt)) * np.exp(-tt * 160)

L0 = ev("l_call")["start"]
add(sfx, pop(), 0.15, 0.4)
add(sfx, pop(), L0 - 0.3, 0.4)
add(sfx, pop(), ev("r_call")["start"] - 0.35, 0.4)
add(sfx, shutter(), scene2, 0.35)
for k in range(4):
    add(sfx, paper(), ev("n1")["start"] + 1.6 + k * 0.45, 0.25)
    add(sfx, coin(), ev("n1")["start"] + 1.8 + k * 0.5, 0.08)
add(sfx, chime(), scene3 + 0.2, 0.30)            # Saathi notification
add(sfx, click(), ev("l_close")["start"] - 0.25, 0.4)
lc = ev("l_close")
for k in range(4):
    add(sfx, pop(), lc["start"] + 0.6 + k * (lc["end"] - lc["start"] - 0.6) / 4, 0.3)
add(sfx, chime(), ev("n4")["start"] + 1.6, 0.25)  # checked shield
add(sfx, pop(), ev("l_step")["start"] - 0.3, 0.3)
add(sfx, paper(), scene5 + 0.1, 0.3)
add(sfx, paper(), scene5 + 0.5, 0.25)
for k in range(4):
    add(sfx, pop(), scene6 + 0.2 + k * 0.35, 0.22)
n7 = ev("n7")
add(sfx, click(), n7["start"] + 1.5, 0.5)         # consent tap
add(sfx, pop(), n7["start"] + 2.6, 0.3)
add(sfx, pop(), scene7 + 0.1, 0.35)

# ---------------- mix with ducking ----------------
venv = np.abs(voice)
k = int(0.25 * SR)
venv = np.convolve(venv, np.ones(k) / k, "same")
duck = 1.0 - 0.6 * np.clip(venv * 8, 0, 1)
mix = voice * 0.95 + music * duck * 0.9 + sfx * 0.8
fade = int(1.2 * SR)
mix[-fade:] *= np.linspace(1, 0, fade)
mix = mix / max(1.0, np.abs(mix).max() / 0.95)
with wave.open("mix.wav", "w") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())

json.dump(dict(total=TOTAL, fps=FPS, events=events,
               marks=dict(scene2=scene2, scene3=scene3, scene5=scene5, scene6=scene6, scene7=scene7)),
          open("timeline.json", "w"), ensure_ascii=False, indent=1)
for e in events:
    print(f'{e["start"]:6.2f}-{e["end"]:6.2f} {e["key"]}')
