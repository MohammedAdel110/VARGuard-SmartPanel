"""Generate a loud, loopable dual-tone industrial emergency fire siren WAV file."""

from __future__ import annotations

import math
import struct
import wave
from pathlib import Path

OUT_PATH = (
    Path(__file__).resolve().parent.parent
    / "android"
    / "app"
    / "src"
    / "main"
    / "res"
    / "raw"
    / "siren.wav"
)

SAMPLE_RATE = 44100
DURATION_SECONDS = 4.0  # 4 exact cycles of 1.0s each for seamless looping
NUM_SAMPLES = int(SAMPLE_RATE * DURATION_SECONDS)


def generate_siren_wav(output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)

    # Industrial dual-tone fire alarm (EN 54 / IEC style):
    # - 1.0 second cycle repeated 4 times (exact integer cycles for clickless looping)
    # - First 0.50s: high-urgency swept tone 880 Hz -> 1480 Hz with crisp 2nd & 3rd harmonics
    # - Next 0.42s: alternating dual-tone 1320 Hz + 990 Hz modulated burst
    # - Final 0.08s: brief crisp gap for unmistakable industrial pulse cadence
    phase1 = 0.0
    phase2 = 0.0
    frames = bytearray()
    max_amp = 31500  # ~96% full-scale 16-bit PCM for maximum audibility on phone speakers

    for i in range(NUM_SAMPLES):
        t = i / SAMPLE_RATE
        cycle_t = t % 1.0

        if cycle_t < 0.50:
            # Rising industrial sweep 860 Hz -> 1520 Hz
            u = cycle_t / 0.50
            f1 = 860.0 + (1520.0 - 860.0) * u
            f2 = f1 * 1.5  # fifth harmonic for piercing industrial clarity
            env = 1.0
            if cycle_t < 0.015:
                env = cycle_t / 0.015
            elif cycle_t > 0.485:
                env = (0.50 - cycle_t) / 0.015
        elif cycle_t < 0.92:
            # Urgent dual-tone alternating step (1380 Hz / 960 Hz)
            sub_t = cycle_t - 0.50
            f1 = 1380.0 if sub_t < 0.21 else 960.0
            f2 = 2070.0 if sub_t < 0.21 else 1440.0
            env = 1.0
            if sub_t < 0.012:
                env = sub_t / 0.012
            elif cycle_t > 0.905:
                env = (0.92 - cycle_t) / 0.015
        else:
            f1 = 960.0
            f2 = 1440.0
            env = 0.0

        phase1 += 2.0 * math.pi * f1 / SAMPLE_RATE
        phase2 += 2.0 * math.pi * f2 / SAMPLE_RATE

        # Rich harmonic blend (fundamental + 2nd + soft-clipped 3rd) so small phone speakers project loudly
        raw = (
            0.62 * math.sin(phase1)
            + 0.26 * math.sin(phase2)
            + 0.16 * math.sin(2.0 * phase1)
            + 0.08 * math.sin(3.0 * phase1)
        )
        # Soft saturation limiter to keep peak crisp without harsh digital wrap
        limited = math.tanh(raw * 1.35) / math.tanh(1.35)
        sample = int(max(-32767, min(32767, round(limited * env * max_amp))))
        frames.extend(struct.pack("<h", sample))

    with wave.open(str(output_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(bytes(frames))

    print(f"Generated {output_path} ({output_path.stat().st_size:,} bytes, {DURATION_SECONDS:.1f}s @ {SAMPLE_RATE}Hz)")


if __name__ == "__main__":
    generate_siren_wav(OUT_PATH)
