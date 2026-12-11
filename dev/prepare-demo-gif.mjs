#!/usr/bin/env node
/**
 * Helper to optimize a recorded side-by-side chat + canvas clip (MP4/WebM/MOV/GIF)
 * into a crisp, web-sized GIF (default target: docs/preview-canvas.gif, <= 3 MB)
 * using ffmpeg palettegen/paletteuse.
 *
 * Recommended capture setup (1280x720 or 1440x900 side-by-side layout):
 *   - Left 40%: Chat window (GitHub Copilot app, VS Code Copilot Chat, or Antigravity)
 *   - Right 60%: Contextarium canvas docked beside chat
 *   - Record 12-18s showing: prompt -> live panel arrival -> pan/zoom -> Story Beat
 *
 * Usage:
 *   node dev/prepare-demo-gif.mjs <input-video> [output-gif] [--width 1040] [--fps 12]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

function parseArgs(argv) {
  const opts = { width: 1040, fps: 12 };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--width' && argv[i + 1]) opts.width = Number(argv[++i]);
    else if (arg === '--fps' && argv[i + 1]) opts.fps = Number(argv[++i]);
    else positional.push(arg);
  }
  return { input: positional[0] ?? null, output: positional[1] ?? 'docs/preview-canvas.gif', ...opts };
}

export function buildFfmpegArgs({ input, output, width = 1040, fps = 12 }) {
  const filter = `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
  return ['-y', '-i', input, '-vf', filter, '-loop', '0', output];
}

if (process.argv[1]?.endsWith('prepare-demo-gif.mjs')) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input) {
    console.log('Usage: node dev/prepare-demo-gif.mjs <input-video> [docs/preview-canvas.gif] [--width 1040] [--fps 12]');
    process.exit(0);
  }
  const inputPath = resolve(args.input);
  const outputPath = resolve(args.output);
  if (!existsSync(inputPath)) {
    console.error('Input file not found:', inputPath);
    process.exit(1);
  }
  execFileSync('ffmpeg', buildFfmpegArgs({ input: inputPath, output: outputPath, width: args.width, fps: args.fps }), { stdio: 'inherit' });
  const bytes = statSync(outputPath).size;
  console.log(`Generated ${outputPath} (${(bytes / 1048576).toFixed(2)} MB)`);
}
