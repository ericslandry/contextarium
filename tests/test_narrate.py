import asyncio
import base64
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock


def _load_narrate():
    path = Path(__file__).resolve().parents[1] / "runtime" / "narrate.py"
    spec = importlib.util.spec_from_file_location("narrate", path)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


narrate = _load_narrate()


def make_mp3_frame(version: int = 3, bitrate_idx: int = 9, rate_idx: int = 0, padding: int = 0) -> bytes:
    """Construct a valid synthetic Layer-3 MP3 frame header + zero payload.

    Defaults: MPEG1 (version=3), Layer III, 128 kbps (bitrate_idx=9), 44100 Hz (rate_idx=0).
    Frame length = (144 * 128000) // 44100 + padding = 417 + padding bytes.
    """
    b0 = 0xFF
    b1 = 0xE0 | ((version & 0x03) << 3) | (1 << 1) | 0x01  # layer=1 (Layer III), no CRC
    b2 = ((bitrate_idx & 0x0F) << 4) | ((rate_idx & 0x03) << 2) | ((padding & 0x01) << 1)
    b3 = 0x00
    header = bytes([b0, b1, b2, b3])
    info = narrate._decode_mp3_header(header, 0)
    assert info is not None
    frame_len = info[0]
    return header + b"\x55" * (frame_len - 4)


def make_id3v2_tag(payload_size: int) -> bytes:
    encoded = bytes([
        (payload_size >> 21) & 0x7F,
        (payload_size >> 14) & 0x7F,
        (payload_size >> 7) & 0x7F,
        payload_size & 0x7F,
    ])
    return b"ID3\x03\x00\x00" + encoded + b"\x00" * payload_size


class NarrateTests(unittest.TestCase):
    def test_id3v2_length(self):
        self.assertEqual(narrate._id3v2_length(b""), 0)
        self.assertEqual(narrate._id3v2_length(b"NOTID3"), 0)
        tag = make_id3v2_tag(256)
        self.assertEqual(narrate._id3v2_length(tag), 266)

    def test_extract_mp3_frames_mpeg1_and_mpeg2(self):
        mpeg1_frame = make_mp3_frame(version=3, bitrate_idx=9, rate_idx=0)  # 128kbps @ 44100Hz
        stream = make_id3v2_tag(32) + b"JUNK" + mpeg1_frame * 3
        frames, duration, spec = narrate.extract_mp3_frames(stream)
        self.assertEqual(frames, mpeg1_frame * 3)
        self.assertAlmostEqual(duration, 3 * 1152 / 44100, places=6)
        self.assertIsNotNone(spec)
        self.assertEqual(spec[:4], (3, 128000, 44100, 1152))

        mpeg2_frame = make_mp3_frame(version=2, bitrate_idx=6, rate_idx=1)  # 48kbps @ 24000Hz
        frames2, duration2, spec2 = narrate.extract_mp3_frames(mpeg2_frame * 2)
        self.assertEqual(frames2, mpeg2_frame * 2)
        self.assertAlmostEqual(duration2, 2 * 576 / 24000, places=6)
        self.assertEqual(spec2[:4], (2, 48000, 24000, 576))

    def test_synthesize_silence_frames_produces_decodable_mp3(self):
        sample = make_mp3_frame(version=3, bitrate_idx=9, rate_idx=0, padding=1)
        _, _, spec = narrate.extract_mp3_frames(sample)
        pad_bytes, pad_sec = narrate.synthesize_silence_frames(spec, 0.5)
        self.assertGreater(pad_sec, 0.45)
        self.assertLess(pad_sec, 0.55)
        parsed_bytes, parsed_sec, _ = narrate.extract_mp3_frames(pad_bytes)
        self.assertEqual(len(parsed_bytes), len(pad_bytes))
        self.assertAlmostEqual(parsed_sec, pad_sec, places=6)

    def test_extract_workspace_and_inject_narration(self):
        doc = {
            "format": "contextarium-workspace",
            "version": 1,
            "beats": [{"id": None, "caption": "Overview"}],
            "compositions": [],
        }
        html = (
            "<!doctype html><html><body>"
            f'<script id="contextarium-data">window.__CONTEXTARIUM_STANDALONE__ = {json.dumps(doc)};</script>'
            f"{narrate.NARRATION_SLOT}"
            "</body></html>"
        )
        self.assertEqual(narrate.extract_workspace_from_html(html), doc)

        with self.assertRaises(ValueError):
            narrate.extract_workspace_from_html("<html><body>No data</body></html>")

        injected = narrate.inject_narration_into_html(
            html,
            {"src": "narration.mp3", "note": "</script>\u2028\u2029", "total": 1.0, "beats": [{"start": 0, "end": 1.0}]},
        )
        self.assertIn('id="contextarium-narration"', injected)
        self.assertNotIn("</script>\u2028", injected)
        self.assertIn("\\u003c/script\\u003e\\u2028\\u2029", injected)

        replaced = narrate.inject_narration_into_html(
            injected,
            {"src": "updated.mp3", "total": 2.0, "beats": [{"start": 0, "end": 2.0}]},
        )
        self.assertEqual(replaced.count('id="contextarium-narration"'), 1)
        self.assertIn("updated.mp3", replaced)
        self.assertNotIn("narration.mp3", replaced)

        with self.assertRaises(ValueError):
            narrate.inject_narration_into_html("<html><body>No slot</body></html>", {"src": "x.mp3"})

    def test_stitch_beats_timeline_and_validation(self):
        frame = make_mp3_frame(version=3, bitrate_idx=9, rate_idx=0)
        calls = []

        async def fake_synth(text, voice, rate):
            calls.append((text, voice, rate))
            return frame * (10 if "First" in text else 20)

        beats = [
            {"id": None, "caption": "Fallback caption", "narration": "First full narration"},
            {"id": "card-1", "caption": "Second beat caption"},
        ]
        mp3_bytes, timeline = asyncio.run(
            narrate.stitch_beats(beats, "TestVoice", "+0%", gap=0.25, synth_fn=fake_synth)
        )
        self.assertEqual([c[0] for c in calls], ["First full narration", "Second beat caption"])
        self.assertEqual(len(timeline["beats"]), 2)
        self.assertEqual(timeline["beats"][0]["start"], 0.0)
        self.assertGreater(timeline["beats"][1]["start"], timeline["beats"][0]["end"])
        self.assertAlmostEqual(timeline["total"], timeline["beats"][1]["end"], places=3)
        decoded, decoded_sec, _ = narrate.extract_mp3_frames(mp3_bytes)
        self.assertEqual(len(decoded), len(mp3_bytes))
        self.assertAlmostEqual(decoded_sec, timeline["total"], places=2)

        with self.assertRaises(ValueError):
            asyncio.run(narrate.stitch_beats([{"id": None, "caption": "   "}], "V", "+0%", 0, synth_fn=fake_synth))

        async def bad_synth(_text, _voice, _rate):
            return b"not-an-mp3"

        with self.assertRaises(RuntimeError):
            asyncio.run(narrate.stitch_beats([{"id": None, "caption": "Hello"}], "V", "+0%", 0, synth_fn=bad_synth))

    def test_main_html_embedded_external_and_json_modes(self):
        frame = make_mp3_frame(version=3, bitrate_idx=9, rate_idx=0) * 5

        async def fake_stitch(beats, voice, rate, gap, synth_fn=None, compositions=None):
            return frame, {"total": 0.131, "beats": [{"start": 0.0, "end": 0.131} for _ in beats]}

        doc = {
            "format": "contextarium-workspace",
            "version": 1,
            "beats": [{"id": None, "caption": "Intro"}],
            "compositions": [],
        }
        html = (
            "<!doctype html><html><body>"
            f'<script id="contextarium-data">window.__CONTEXTARIUM_STANDALONE__ = {json.dumps(doc)};</script>'
            f"{narrate.NARRATION_SLOT}</body></html>"
        )

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            html_in = root / "explainer.html"
            html_in.write_text(html, encoding="utf-8")

            with mock.patch.object(narrate, "stitch_beats", side_effect=fake_stitch):
                # Embedded base64 HTML mode
                self.assertEqual(narrate.main([str(html_in)]), 0)
                embedded_out = root / "explainer-narrated.html"
                embedded_text = embedded_out.read_text(encoding="utf-8")
                expected_b64 = base64.b64encode(frame).decode("ascii")
                self.assertIn(f"data:audio/mpeg;base64,{expected_b64}", embedded_text)

                # External audio HTML mode
                ext_out = root / "out" / "custom.html"
                self.assertEqual(narrate.main([str(html_in), "--out", str(ext_out), "--external-audio"]), 0)
                self.assertEqual((root / "out" / "narration.mp3").read_bytes(), frame)
                self.assertIn('"src": "narration.mp3"', ext_out.read_text(encoding="utf-8"))

                # JSON mode
                json_in = root / "workspace.json"
                json_in.write_text(json.dumps(doc), encoding="utf-8")
                json_out_dir = root / "json-out"
                self.assertEqual(narrate.main([str(json_in), "--out-dir", str(json_out_dir)]), 0)
                self.assertEqual((json_out_dir / "narration.mp3").read_bytes(), frame)
                timeline = json.loads((json_out_dir / "timeline.json").read_text(encoding="utf-8"))
                self.assertEqual(timeline["total"], 0.131)

                # Error cases: no beats and invalid extension
                empty_json = root / "empty.json"
                empty_json.write_text(json.dumps({**doc, "beats": []}), encoding="utf-8")
                with self.assertRaises(ValueError):
                    narrate.main([str(empty_json)])

                bad_ext = root / "notes.txt"
                bad_ext.write_text("hi", encoding="utf-8")
                with self.assertRaises(ValueError):
                    narrate.main([str(bad_ext)])

                # Security validation: invalid voice, rate, gap, and segment count
                with self.assertRaises(ValueError):
                    narrate.main([str(html_in), "--voice", "bad voice; rm -rf"])
                with self.assertRaises(ValueError):
                    narrate.main([str(html_in), "--rate", "fast"])
                with self.assertRaises(ValueError):
                    narrate.main([str(html_in), "--gap", "99"])
                too_many = root / "too-many.json"
                too_many.write_text(
                    json.dumps({**doc, "beats": [{"id": None, "caption": f"B{i}"} for i in range(narrate.MAX_SEGMENTS + 1)]}),
                    encoding="utf-8",
                )
                with self.assertRaises(ValueError):
                    narrate.main([str(too_many)])

    def test_stitch_beats_with_per_panel_narration_and_extra_branch_panels(self):
        frame = make_mp3_frame(version=3, bitrate_idx=9, rate_idx=0) * 4
        spoken_calls = []

        async def fake_synth(text, _voice, _rate):
            spoken_calls.append(text)
            return frame

        beats = [
            {"id": "hub", "caption": "Hub"},
            {"id": "branch-a", "caption": "Alpha", "narration": "Beat alpha narration"},
        ]
        compositions = [
            {"id": "hub", "title": "Hub", "narration": "Panel hub narration"},
            {"id": "branch-a", "title": "Alpha"},
            {"id": "branch-b", "title": "Beta", "narration": "Extra branch beta narration"},
        ]
        mp3, timeline = asyncio.run(
            narrate.stitch_beats(beats, "V", "+0%", 0.2, synth_fn=fake_synth, compositions=compositions)
        )
        self.assertTrue(len(mp3) > 0)
        self.assertEqual(spoken_calls, ["Panel hub narration", "Beat alpha narration", "Extra branch beta narration"])
        self.assertEqual(len(timeline["beats"]), 2)
        self.assertEqual(set(timeline["panels"].keys()), {"hub", "branch-a", "branch-b"})
        self.assertGreater(timeline["panels"]["branch-b"]["start"], timeline["panels"]["branch-a"]["end"])


if __name__ == "__main__":
    unittest.main()
