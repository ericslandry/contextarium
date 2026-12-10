#!/usr/bin/env python3
"""Add OS-agnostic neural MP3 narration to a Contextarium playable HTML export.

Works on Windows, macOS, and Linux with Python 3.10+ and `pip install edge-tts`
(no ffmpeg or Node.js required).

Privacy notice: Narration and beat caption text is sent over the network to
Microsoft Edge's cloud text-to-speech service (`edge-tts`). Do not run this
script on confidential boards unless cloud TTS egress is acceptable.

Usage:
  python runtime/narrate.py contextarium-explainer.html
  python runtime/narrate.py contextarium-explainer.html --out narrated.html
  python runtime/narrate.py contextarium-explainer.html --external-audio
  python runtime/narrate.py contextarium-workspace.json --out-dir ./narration
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import re
import sys
from pathlib import Path

DEFAULT_VOICE = "en-US-AvaMultilingualNeural"
DEFAULT_RATE = "+4%"
MAX_RETRIES = 5
MAX_SEGMENTS = 64
MAX_INPUT_BYTES = 20_000_000
VOICE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$")
RATE_RE = re.compile(r"^[+-]\d{1,3}%$")

MPEG1_L3_BITRATES = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0)
MPEG2_L3_BITRATES = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0)
MPEG1_RATES = (44100, 48000, 32000, 0)
MPEG2_RATES = (22050, 24000, 16000, 0)

DATA_SCRIPT_RE = re.compile(
    r'<script\s+id="contextarium-data">\s*window\.__CONTEXTARIUM_STANDALONE__\s*=\s*(.*?);\s*</script>',
    re.DOTALL,
)
NARRATION_SCRIPT_RE = re.compile(
    r'<script\s+id="contextarium-narration">.*?</script>',
    re.DOTALL,
)
NARRATION_SLOT = "<!-- CONTEXTARIUM_NARRATION_SLOT -->"


def _id3v2_length(raw: bytes) -> int:
    if len(raw) < 10 or raw[:3] != b"ID3":
        return 0
    size = ((raw[6] & 0x7F) << 21) | ((raw[7] & 0x7F) << 14) | ((raw[8] & 0x7F) << 7) | (raw[9] & 0x7F)
    return 10 + size


def _decode_mp3_header(raw: bytes, pos: int):
    if pos + 4 > len(raw) or raw[pos] != 0xFF or (raw[pos + 1] & 0xE0) != 0xE0:
        return None
    version = (raw[pos + 1] >> 3) & 0x03
    layer = (raw[pos + 1] >> 1) & 0x03
    bitrate_idx = (raw[pos + 2] >> 4) & 0x0F
    rate_idx = (raw[pos + 2] >> 2) & 0x03
    padding = (raw[pos + 2] >> 1) & 0x01
    if layer != 1 or bitrate_idx in (0, 15) or rate_idx == 3 or version not in (2, 3):
        return None
    if version == 3:
        bitrate = MPEG1_L3_BITRATES[bitrate_idx] * 1000
        sample_rate = MPEG1_RATES[rate_idx]
        samples = 1152
        scale = 144
    else:
        bitrate = MPEG2_L3_BITRATES[bitrate_idx] * 1000
        sample_rate = MPEG2_RATES[rate_idx]
        samples = 576
        scale = 72
    frame_len = (scale * bitrate) // sample_rate + padding
    return frame_len, samples, sample_rate, bitrate, version


def extract_mp3_frames(raw: bytes):
    """Parse Layer-3 MP3 frames and return (frame_bytes, duration_seconds, header_spec)."""
    out = bytearray()
    total_sec = 0.0
    spec = None
    idx = _id3v2_length(raw)
    end = len(raw)
    while idx + 4 <= end:
        info = _decode_mp3_header(raw, idx)
        if info is None or idx + info[0] > end:
            idx += 1
            continue
        frame_len, samples, sample_rate, bitrate, version = info
        if spec is None:
            spec = (version, bitrate, sample_rate, samples, raw[idx : idx + 4])
        out.extend(raw[idx : idx + frame_len])
        total_sec += samples / sample_rate
        idx += frame_len
    return bytes(out), total_sec, spec


def synthesize_silence_frames(spec, seconds: float):
    """Generate silent MP3 frames matching an existing stream spec."""
    version, bitrate, sample_rate, samples, hdr = spec
    header = bytearray(hdr)
    header[1] |= 0x01  # disable CRC bit
    header[2] &= ~0x02  # clear padding bit
    scale = 144 if version == 3 else 72
    frame_len = (scale * bitrate) // sample_rate
    frame_sec = samples / sample_rate
    count = max(1, round(seconds / frame_sec))
    unit = bytes(header) + b"\x00" * max(0, frame_len - 4)
    return unit * count, count * frame_sec


def extract_workspace_from_html(html: str) -> dict:
    match = DATA_SCRIPT_RE.search(html)
    if not match:
        raise ValueError("Input HTML does not contain an embedded Contextarium workspace (#contextarium-data).")
    return json.loads(match.group(1))


def safe_inline_json(value: object) -> str:
    return (
        json.dumps(value, ensure_ascii=False)
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def inject_narration_into_html(html: str, narration: dict) -> str:
    tag = f'<script id="contextarium-narration">window.__CONTEXTARIUM_NARRATION__ = {safe_inline_json(narration)};</script>'
    if NARRATION_SCRIPT_RE.search(html):
        return NARRATION_SCRIPT_RE.sub(lambda _: tag, html, count=1)
    if NARRATION_SLOT in html:
        return html.replace(NARRATION_SLOT, tag, 1)
    raise ValueError("Input HTML does not contain a Contextarium narration slot.")


async def synthesize_beat_mp3(text: str, voice: str, rate: str) -> bytes:
    try:
        import edge_tts
    except ImportError as exc:
        raise RuntimeError("Missing `edge-tts`. Install it with: pip install edge-tts") from exc

    last_error = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            comm = edge_tts.Communicate(text, voice, rate=rate, connect_timeout=10, receive_timeout=30)
            audio = bytearray()
            async for chunk in comm.stream():
                if chunk.get("type") == "audio":
                    audio.extend(chunk["data"])
            if len(audio) > 512:
                return bytes(audio)
            last_error = "empty audio stream"
        except Exception as exc:  # pragma: no cover - network retry path
            last_error = exc
        print(f"  attempt {attempt} failed ({last_error}), retrying...", file=sys.stderr)
        await asyncio.sleep(1.5 * attempt)
    raise RuntimeError(f"Failed to synthesize narration after {MAX_RETRIES} attempts: {last_error}")


async def stitch_beats(
    beats: list[dict],
    voice: str,
    rate: str,
    gap: float,
    synth_fn=synthesize_beat_mp3,
    compositions: list[dict] | None = None,
):
    comp_by_id = {
        comp["id"]: comp
        for comp in (compositions or [])
        if isinstance(comp, dict) and isinstance(comp.get("id"), str)
    }
    segments: list[tuple[str, str | None, str]] = []
    covered_panels: set[str] = set()
    for idx, beat in enumerate(beats):
        target_id = beat.get("id") if isinstance(beat.get("id"), str) else None
        panel_narration = (comp_by_id.get(target_id) or {}).get("narration") if target_id else None
        spoken = (beat.get("narration") or panel_narration or beat.get("caption") or "").strip()
        if not spoken:
            raise ValueError(f"Beat {idx} has neither narration nor caption text.")
        segments.append(("beat", target_id, spoken))
        if target_id:
            covered_panels.add(target_id)
    for comp in (compositions or []):
        if not isinstance(comp, dict):
            continue
        cid = comp.get("id")
        spoken = (comp.get("narration") or "").strip()
        if isinstance(cid, str) and spoken and cid not in covered_panels:
            segments.append(("panel", cid, spoken))
            covered_panels.add(cid)

    combined = bytearray()
    timeline = []
    panels: dict[str, dict[str, float]] = {}
    cursor = 0.0
    stream_spec = None
    for idx, (kind, target_id, spoken) in enumerate(segments):
        raw = await synth_fn(spoken, voice, rate)
        frames, duration, spec = extract_mp3_frames(raw)
        if not frames or spec is None:
            raise RuntimeError(f"No valid MP3 frames decoded for {kind} {idx}.")
        stream_spec = stream_spec or spec
        start = round(cursor, 3)
        end = round(cursor + duration, 3)
        combined.extend(frames)
        slot = {"start": start, "end": end}
        if kind == "beat":
            timeline.append(slot)
        if target_id and target_id not in panels:
            panels[target_id] = slot
        cursor += duration
        if gap > 0 and idx < len(segments) - 1:
            pad_bytes, pad_sec = synthesize_silence_frames(stream_spec, gap)
            combined.extend(pad_bytes)
            cursor += pad_sec
    result = {"total": round(cursor, 3), "beats": timeline}
    if panels:
        result["panels"] = panels
    return bytes(combined), result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("input", type=Path, help="Exported Contextarium .html or .json workspace")
    parser.add_argument("--out", type=Path, default=None, help="Output .html path (default: <stem>-narrated.html)")
    parser.add_argument("--out-dir", type=Path, default=None, help="Output directory for JSON mode or external MP3")
    parser.add_argument("--external-audio", action="store_true", help="Write separate narration.mp3 instead of embedding base64")
    parser.add_argument("--voice", default=DEFAULT_VOICE, help=f"Edge TTS neural voice (default: {DEFAULT_VOICE})")
    parser.add_argument("--rate", default=DEFAULT_RATE, help=f"Speech rate (default: {DEFAULT_RATE.replace('%', '%%')})")
    parser.add_argument("--gap", type=float, default=0.6, help="Silence gap between beats in seconds (default: 0.6)")
    args = parser.parse_args(argv)

    if not VOICE_RE.match(args.voice):
        raise ValueError(f"Invalid voice identifier: {args.voice!r}")
    if not RATE_RE.match(args.rate):
        raise ValueError(f"Invalid speech rate (expected e.g. +4% or -10%): {args.rate!r}")
    if not (0.0 <= args.gap <= 10.0):
        raise ValueError("Silence gap must be between 0 and 10 seconds.")
    if args.input.stat().st_size > MAX_INPUT_BYTES:
        raise ValueError(f"Input file exceeds {MAX_INPUT_BYTES} byte limit.")

    suffix = args.input.suffix.lower()
    if suffix == ".html":
        html = args.input.read_text(encoding="utf-8")
        doc = extract_workspace_from_html(html)
    elif suffix == ".json":
        html = None
        doc = json.loads(args.input.read_text(encoding="utf-8"))
    else:
        raise ValueError("Expected a .html or .json Contextarium export.")

    beats = doc.get("beats") or []
    compositions = doc.get("compositions") or []
    extra_panel_count = sum(
        1 for c in compositions
        if isinstance(c, dict) and (c.get("narration") or "").strip()
        and c.get("id") not in {b.get("id") for b in beats if isinstance(b, dict)}
    )
    total_segments = len(beats) + extra_panel_count
    if total_segments == 0:
        raise ValueError("Workspace has no Story Beats or panel narrations to narrate.")
    if total_segments > MAX_SEGMENTS:
        raise ValueError(f"Workspace has {total_segments} narration segments (max {MAX_SEGMENTS}).")

    print(f"Synthesizing {total_segments} segments with {args.voice} ({args.rate})...", file=sys.stderr)
    mp3_bytes, timeline = asyncio.run(stitch_beats(beats, args.voice, args.rate, args.gap, compositions=compositions))

    if html is not None:
        out_html = (args.out or args.input.with_name(args.input.stem + "-narrated.html")).resolve()
        out_html.parent.mkdir(parents=True, exist_ok=True)
        if args.external_audio:
            mp3_path = out_html.with_name("narration.mp3")
            mp3_path.write_bytes(mp3_bytes)
            src = mp3_path.name
        else:
            src = "data:audio/mpeg;base64," + base64.b64encode(mp3_bytes).decode("ascii")
        narrated_html = inject_narration_into_html(html, {"src": src, **timeline})
        out_html.write_text(narrated_html, encoding="utf-8")
        print(f"Wrote {out_html} ({timeline['total']}s narration)", file=sys.stderr)
    else:
        out_dir = (args.out_dir or args.input.parent).resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "narration.mp3").write_bytes(mp3_bytes)
        (out_dir / "timeline.json").write_text(json.dumps(timeline, indent=2), encoding="utf-8")
        print(f"Wrote narration.mp3 ({timeline['total']}s) and timeline.json to {out_dir}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
