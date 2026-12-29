import { extractLastSingableLetter } from '../data/antakshariData';

export interface ParsedLyricLine {
  timeMs: number | null;
  text: string;
  tokens: string[];
}

const LRC_LINE_RE = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Parses either LRC-timestamped lyrics (`[00:14.20] Line`) or plain newline lyrics
 * into clean displayable lines with pre-computed word tokens for live matching.
 */
export function parseLyrics(lyricsText: string): ParsedLyricLine[] {
  if (!lyricsText || !lyricsText.trim()) return [];
  const rawLines = lyricsText.replace(/\r\n/g, '\n').split('\n');
  const parsed: ParsedLyricLine[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // Skip metadata tags like [ar:Artist], [ti:Title], [by:...]
    if (/^\[[a-z]{2,4}:[^\]]*\]$/i.test(trimmed)) continue;

    const match = trimmed.match(LRC_LINE_RE);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = (match[3] || '0').padEnd(3, '0').slice(0, 3);
      const ms = mins * 60000 + secs * 1000 + Number(fracStr);
      const text = match[4].replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
      if (!text) continue;
      parsed.push({ timeMs: ms, text, tokens: tokenize(text) });
    } else {
      const text = trimmed.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
      if (!text) continue;
      parsed.push({ timeMs: null, text, tokens: tokenize(text) });
    }
    if (parsed.length >= 240) break;
  }

  return parsed;
}

/**
 * Matches newly heard vocal words against the song's lyric lines to track
 * which line the singer is currently singing in real time.
 */
export function findBestMatchingLine(
  lines: ParsedLyricLine[],
  heardText: string,
  currentIdx: number,
): number | null {
  if (lines.length === 0) return null;
  const allTokens = tokenize(heardText);
  if (allTokens.length < 2) return null;

  // Focus on the freshest 8 words sung so the tracker moves forward smoothly
  const recentTokens = allTokens.slice(-8);
  const recentSet = new Set(recentTokens);

  let bestIdx: number | null = null;
  let bestScore = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.tokens.length === 0) continue;

    let overlap = 0;
    for (const tok of line.tokens) {
      if (recentSet.has(tok)) {
        overlap += 1;
      } else {
        // Soft prefix match for slight Hinglish spelling differences (e.g. "pyar" vs "pyaar")
        for (const heard of recentTokens) {
          if (
            heard.length >= 4 &&
            tok.length >= 4 &&
            (tok.startsWith(heard.slice(0, 4)) || heard.startsWith(tok.slice(0, 4)))
          ) {
            overlap += 0.6;
            break;
          }
        }
      }
    }

    if (overlap < 1.2) continue;

    let score = overlap / Math.sqrt(line.tokens.length);
    // Gentle forward-proximity preference so repeated hooks advance naturally
    const delta = i - currentIdx;
    if (delta >= 0 && delta <= 6) {
      score += 0.35;
    } else if (delta > 6 && delta <= 16) {
      score += 0.15;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 0.75 ? bestIdx : null;
}

export function extractEndingLetterFromLyrics(
  lines: ParsedLyricLine[],
  currentIdx: number,
  songTitle: string,
): string | null {
  const activeLine = lines[currentIdx]?.text || '';
  return (
    extractLastSingableLetter(activeLine) ||
    extractLastSingableLetter(songTitle) ||
    null
  );
}
