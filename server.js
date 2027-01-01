import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const distDir = path.join(__dirname, 'dist');

const LRCLIB_UA = 'ChaloPlay/1.1 (https://github.com/AYWM/holiday-games)';
const MAX_LYRICS_CHARS = 11500;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;

const responseCache = new Map();

function cacheGet(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

// Lightweight Devanagari-to-Latin transliterator so Hindi voice recognition (hi-IN)
// matches Romanized Bollywood titles & lyrics on LRCLIB and iTunes cleanly.
const DEV_VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};
const DEV_MATRAS = {
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h',
};
const DEV_CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f',
};

function transliterateDevanagari(input) {
  if (!/[\u0900-\u097F]/.test(input)) return input;
  const chars = Array.from(input);
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (next === '़' && DEV_CONSONANTS[ch + next]) {
      const base = DEV_CONSONANTS[ch + next];
      const after = chars[i + 2];
      i += 1;
      if (after === '्') {
        out += base;
        i += 1;
      } else if (after && DEV_MATRAS[after]) {
        out += base + DEV_MATRAS[after];
        i += 1;
      } else {
        out += after && /[\u0900-\u097F]/.test(after) ? base + 'a' : base;
      }
      continue;
    }
    if (DEV_CONSONANTS[ch]) {
      const base = DEV_CONSONANTS[ch];
      if (next === '्') {
        out += base;
        i += 1;
      } else if (next && DEV_MATRAS[next]) {
        out += base + DEV_MATRAS[next];
        i += 1;
      } else {
        out += next && /[\u0900-\u097F]/.test(next) ? base + 'a' : base;
      }
    } else if (DEV_VOWELS[ch]) {
      out += DEV_VOWELS[ch];
    } else if (DEV_MATRAS[ch]) {
      out += DEV_MATRAS[ch];
    } else if (ch === '्' || ch === '़') {
      // skip standalone halant/nukta
    } else {
      out += ch;
    }
  }
  return out;
}

function cleanTrackTitle(raw) {
  return String(raw || '')
    .replace(/\s*\(From\s+[^)]+\)/gi, '')
    .replace(/\s*\[From\s+[^\]]+\]/gi, '')
    .replace(/\s*\((?:Remastered|Unplugged|Lo-?Fi|Slowed|Reverb|Live|Original|Soundtrack|Motion Picture)[^)]*\)/gi, '')
    .replace(/\s*-\s*(?:Single|Remastered|Live|From .*)$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function primaryArtist(raw) {
  return String(raw || '')
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    .trim();
}

function normalizeKey(title, artist) {
  const t = cleanTrackTitle(title).toLowerCase().replace(/[^a-z0-9]/g, '');
  const a = primaryArtist(artist).toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${t}|${a}`;
}

function trimLyrics(raw) {
  const cleaned = String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= MAX_LYRICS_CHARS) return cleaned;
  const slice = cleaned.slice(0, MAX_LYRICS_CHARS);
  const lastNl = slice.lastIndexOf('\n');
  return lastNl > 200 ? slice.slice(0, lastNl).trim() : slice.trim();
}

function sanitizeHttpsUrl(raw) {
  const s = String(raw || '').trim();
  if (s.startsWith('https://') && s.length <= 300) return s;
  return '';
}

async function fetchJsonSafe(url, headers = {}, timeoutMs = 4500) {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function searchLrclib(params) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.trackName) qs.set('track_name', params.trackName);
  if (params.artistName) qs.set('artist_name', params.artistName);
  const url = `https://lrclib.net/api/search?${qs.toString()}`;
  const data = await fetchJsonSafe(url, { 'User-Agent': LRCLIB_UA, Accept: 'application/json' });
  if (!Array.isArray(data)) return [];
  return data
    .filter((item) => item && !item.instrumental && (item.syncedLyrics || item.plainLyrics))
    .slice(0, 12);
}

async function getLrclibById(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const url = `https://lrclib.net/api/get/${numId}`;
  return await fetchJsonSafe(url, { 'User-Agent': LRCLIB_UA, Accept: 'application/json' });
}

async function searchItunes(term) {
  const qs = new URLSearchParams({
    media: 'music',
    entity: 'song',
    country: 'IN',
    limit: '8',
    term,
  });
  const url = `https://itunes.apple.com/search?${qs.toString()}`;
  const data = await fetchJsonSafe(url, { Accept: 'application/json' });
  if (!data || !Array.isArray(data.results)) return [];
  return data.results.filter((r) => r && r.trackName && r.artistName);
}

async function fetchLyricsOvh(artist, title) {
  const cleanA = primaryArtist(artist);
  const cleanT = cleanTrackTitle(title);
  if (!cleanA || !cleanT) return '';
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanA)}/${encodeURIComponent(cleanT)}`;
  const data = await fetchJsonSafe(url, { Accept: 'application/json' }, 4000);
  if (!data || typeof data.lyrics !== 'string') return '';
  return trimLyrics(data.lyrics);
}

function buildSearchPhrase(raw) {
  const transliterated = transliterateDevanagari(String(raw || ''));
  const cleaned = transliterated
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120);
}

function pickShortHook(phrase) {
  const words = phrase.split(' ').filter((w) => w.length > 0);
  if (words.length <= 6) return phrase;
  return words.slice(0, 6).join(' ');
}

function scoreCandidate(cand, queryTokens, targetLetter) {
  let score = 0;
  const haystack = `${cand.title} ${cand.artist} ${cand.album}`.toLowerCase();
  for (const tok of queryTokens) {
    if (tok.length >= 2 && haystack.includes(tok)) {
      score += 12;
    }
  }
  if (cand.hasSyncedLyrics) score += 28;
  else if (cand.lyricsText) score += 16;
  if (cand.artworkUrl) score += 6;
  if (targetLetter) {
    const firstAlpha = (cand.title.match(/[A-Za-z]/) || [''])[0].toUpperCase();
    if (firstAlpha === targetLetter) score += 10;
  }
  return score;
}

app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'chaloplay' });
});

app.get('/api/songs/detect', async (req, res) => {
  const rawQuery = String(req.query.q || '').trim().slice(0, 220);
  const rawLetter = String(req.query.letter || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 1);

  const normalizedQuery = buildSearchPhrase(rawQuery);
  if (normalizedQuery.length < 2) {
    return res.status(400).json({ error: 'Please sing or type at least 2 characters.' });
  }

  const cacheKey = `detect:${normalizedQuery.toLowerCase()}|${rawLetter}`;
  const cached = cacheGet(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  const hookQuery = pickShortHook(normalizedQuery);
  const [lrcResults, itunesResults] = await Promise.all([
    searchLrclib({ q: hookQuery }),
    searchItunes(hookQuery),
  ]);

  const byKey = new Map();

  for (const item of lrcResults) {
    const title = String(item.trackName || item.name || '').trim().slice(0, 120);
    const artist = String(item.artistName || '').trim().slice(0, 120);
    if (!title || !artist) continue;
    const synced = trimLyrics(item.syncedLyrics || '');
    const plain = trimLyrics(item.plainLyrics || '');
    const lyricsText = synced || plain;
    const key = normalizeKey(title, artist);
    const existing = byKey.get(key);
    if (!existing || (!existing.hasSyncedLyrics && Boolean(synced))) {
      byKey.set(key, {
        id: `lrc-${item.id}`,
        lrclibId: item.id || null,
        title,
        artist,
        album: String(item.albumName || '').trim().slice(0, 120),
        artworkUrl: existing?.artworkUrl || '',
        durationSec: Math.round(Number(item.duration) || 0),
        lyricsSource: lyricsText ? 'lrclib' : '',
        hasSyncedLyrics: Boolean(synced),
        lyricsText,
      });
    }
  }

  for (const track of itunesResults) {
    const rawTitle = String(track.trackName || '').trim();
    const title = cleanTrackTitle(rawTitle).slice(0, 120) || rawTitle.slice(0, 120);
    const artist = String(track.artistName || '').trim().slice(0, 120);
    const album = String(track.collectionName || '').trim().slice(0, 120);
    const artworkUrl = sanitizeHttpsUrl(
      String(track.artworkUrl100 || '').replace('100x100bb', '200x200bb'),
    );
    const key = normalizeKey(title, artist);
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.artworkUrl && artworkUrl) existing.artworkUrl = artworkUrl;
      if (!existing.album && album) existing.album = album;
    } else {
      byKey.set(key, {
        id: `itu-${track.trackId || Math.random().toString(36).slice(2, 8)}`,
        lrclibId: null,
        title,
        artist,
        album,
        artworkUrl,
        durationSec: Math.round((Number(track.trackTimeMillis) || 0) / 1000),
        lyricsSource: '',
        hasSyncedLyrics: false,
        lyricsText: '',
      });
    }
  }

  const queryTokens = normalizedQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const ranked = Array.from(byKey.values()).sort(
    (a, b) =>
      scoreCandidate(b, queryTokens, rawLetter) - scoreCandidate(a, queryTokens, rawLetter),
  );

  // Stage 2: If top match came from iTunes without lyrics yet, fetch accurate lyrics via LRCLIB -> Lyrics.ovh
  const topMatch = ranked[0] || null;
  if (topMatch && !topMatch.lyricsText) {
    const cleanT = cleanTrackTitle(topMatch.title);
    const cleanA = primaryArtist(topMatch.artist);
    const secondPass = await searchLrclib({ trackName: cleanT, artistName: cleanA });
    const lrcHit = secondPass.find((x) => x.syncedLyrics) || secondPass[0] || null;
    if (lrcHit) {
      const synced = trimLyrics(lrcHit.syncedLyrics || '');
      const plain = trimLyrics(lrcHit.plainLyrics || '');
      topMatch.lyricsText = synced || plain;
      topMatch.hasSyncedLyrics = Boolean(synced);
      topMatch.lyricsSource = topMatch.lyricsText ? 'lrclib' : '';
      topMatch.lrclibId = lrcHit.id || null;
    } else {
      const fallbackLyrics = await fetchLyricsOvh(cleanA, cleanT);
      if (fallbackLyrics) {
        topMatch.lyricsText = fallbackLyrics;
        topMatch.hasSyncedLyrics = false;
        topMatch.lyricsSource = 'lyrics.ovh';
      }
    }
  }

  const payload = {
    query: rawQuery,
    normalizedQuery,
    topMatch,
    alternatives: ranked.slice(0, 5).map((item) => ({
      id: item.id,
      lrclibId: item.lrclibId,
      title: item.title,
      artist: item.artist,
      album: item.album,
      artworkUrl: item.artworkUrl,
      durationSec: item.durationSec,
      hasSyncedLyrics: item.hasSyncedLyrics,
      hasLyrics: Boolean(item.lyricsText),
    })),
  };

  cacheSet(cacheKey, payload);
  return res.json(payload);
});

app.get('/api/songs/lyrics', async (req, res) => {
  const title = cleanTrackTitle(String(req.query.title || '')).slice(0, 120);
  const artist = String(req.query.artist || '').trim().slice(0, 120);
  const lrclibId = String(req.query.lrclibId || '').trim();

  if (!title && !lrclibId) {
    return res.status(400).json({ error: 'Missing song title or ID.' });
  }

  const cacheKey = `lyrics:${lrclibId}|${title.toLowerCase()}|${artist.toLowerCase()}`;
  const cached = cacheGet(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let lyricsText = '';
  let hasSyncedLyrics = false;
  let lyricsSource = '';

  if (lrclibId) {
    const rec = await getLrclibById(lrclibId);
    if (rec && (rec.syncedLyrics || rec.plainLyrics)) {
      const synced = trimLyrics(rec.syncedLyrics || '');
      const plain = trimLyrics(rec.plainLyrics || '');
      lyricsText = synced || plain;
      hasSyncedLyrics = Boolean(synced);
      lyricsSource = 'lrclib';
    }
  }

  if (!lyricsText && title) {
    const hits = await searchLrclib({
      trackName: title,
      artistName: primaryArtist(artist),
    });
    const best = hits.find((h) => h.syncedLyrics) || hits[0] || null;
    if (best) {
      const synced = trimLyrics(best.syncedLyrics || '');
      const plain = trimLyrics(best.plainLyrics || '');
      lyricsText = synced || plain;
      hasSyncedLyrics = Boolean(synced);
      lyricsSource = 'lrclib';
    }
  }

  if (!lyricsText && title && artist) {
    const fallback = await fetchLyricsOvh(artist, title);
    if (fallback) {
      lyricsText = fallback;
      hasSyncedLyrics = false;
      lyricsSource = 'lyrics.ovh';
    }
  }

  const payload = { title, artist, lyricsText, hasSyncedLyrics, lyricsSource };
  cacheSet(cacheKey, payload);
  return res.json(payload);
});

app.use(
  express.static(distDir, {
    maxAge: '1d',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
        res.setHeader('Cache-Control', 'public, max-age=604800');
      } else if (filePath.includes(`${path.sep}tinyasr${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    },
  }),
);

app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`ChaloPlay listening at http://localhost:${port}`);
});
