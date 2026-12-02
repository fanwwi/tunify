export interface SyncedWord {
  startMs: number;
  endMs?: number;
  text: string;
}

export interface SyncedLyricLine {
  timeMs: number;
  endMs?: number;
  text: string;
  words?: SyncedWord[];
}

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

function timestampToMs(min: string, sec: string, frac?: string): number {
  const m = parseInt(min, 10) || 0;
  const s = parseInt(sec, 10) || 0;
  let ms = 0;
  if (frac) {
    const clean = frac.slice(0, 3).padEnd(3, '0');
    ms = parseInt(clean, 10) || 0;
  }
  return m * 60_000 + s * 1000 + ms;
}

/**
 * Parses standard LRC (`[00:12.34] Line`) and enhanced word-timed LRC
 * (`[00:12.34] <00:12.34>Word <00:12.80>Two`) into structured JSON lines.
 */
export function parseLrc(raw: string): { lines: SyncedLyricLine[]; hasWordTimings: boolean } {
  const rows = raw.split(/\r?\n/);
  const lines: SyncedLyricLine[] = [];
  let hasWordTimings = false;

  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const wordRegex = /<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>\s*([^<]+)/g;

  for (const row of rows) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    lineRegex.lastIndex = 0;
    while ((match = lineRegex.exec(row)) !== null) {
      timestamps.push(timestampToMs(match[1], match[2], match[3]));
    }
    if (timestamps.length === 0) continue;

    const remainder = row.replace(lineRegex, '').trim();
    if (!remainder) continue;

    // Check for enhanced word-level timestamps `<mm:ss.xx>word`
    const words: SyncedWord[] = [];
    wordRegex.lastIndex = 0;
    let wMatch: RegExpExecArray | null;
    while ((wMatch = wordRegex.exec(remainder)) !== null) {
      const wStart = timestampToMs(wMatch[1], wMatch[2], wMatch[3]);
      const wText = wMatch[4].trim();
      if (wText) words.push({ startMs: wStart, text: wText });
    }

    if (words.length > 0) {
      hasWordTimings = true;
      for (let i = 0; i < words.length - 1; i++) {
        words[i].endMs = words[i + 1].startMs;
      }
    }

    const cleanText = words.length > 0 ? words.map((w) => w.text).join(' ') : remainder;
    for (const timeMs of timestamps) {
      lines.push({
        timeMs,
        text: cleanText,
        ...(words.length > 0 ? { words } : {}),
      });
    }
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  for (let i = 0; i < lines.length - 1; i++) {
    lines[i].endMs = lines[i + 1].timeMs;
  }

  return { lines, hasWordTimings };
}

function vttSrtTimeToMs(ts: string): number {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const [h, m, sPart] = parts;
    const [s, ms = '0'] = sPart.split('.');
    return (
      parseInt(h, 10) * 3_600_000 +
      parseInt(m, 10) * 60_000 +
      parseInt(s, 10) * 1000 +
      parseInt(ms.slice(0, 3).padEnd(3, '0'), 10)
    );
  }
  if (parts.length === 2) {
    const [m, sPart] = parts;
    const [s, ms = '0'] = sPart.split('.');
    return (
      parseInt(m, 10) * 60_000 +
      parseInt(s, 10) * 1000 +
      parseInt(ms.slice(0, 3).padEnd(3, '0'), 10)
    );
  }
  return 0;
}

/**
 * Parses WebVTT (.vtt) and SubRip (.srt) subtitle formats into timed cues.
 */
export function parseSubtitles(content: string): SubtitleCue[] {
  const blocks = content.replace(/^WEBVTT[^\n]*\n?/i, '').trim().split(/\r?\n\r?\n+/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const [startRaw, endRaw] = lines[timeIdx].split('-->');
    if (!startRaw || !endRaw) continue;

    const startMs = vttSrtTimeToMs(startRaw);
    const endMs = vttSrtTimeToMs(endRaw.split(/\s+/)[0]);
    const text = lines
      .slice(timeIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text && endMs >= startMs) {
      cues.push({ startMs, endMs, text });
    }
  }

  return cues.sort((a, b) => a.startMs - b.startMs);
}
