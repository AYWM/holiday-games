export interface SongMatch {
  id: string;
  lrclibId: number | null;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  durationSec: number;
  lyricsSource: string;
  hasSyncedLyrics: boolean;
  lyricsText: string;
}

export interface SongAlternative {
  id: string;
  lrclibId: number | null;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  durationSec: number;
  hasSyncedLyrics: boolean;
  hasLyrics: boolean;
}

export interface DetectSongResponse {
  query: string;
  normalizedQuery: string;
  topMatch: SongMatch | null;
  alternatives: SongAlternative[];
}

export async function detectSongByQuery(
  query: string,
  letter?: string,
  signal?: AbortSignal,
): Promise<DetectSongResponse> {
  const params = new URLSearchParams({ q: query.trim() });
  if (letter) params.set('letter', letter);
  const res = await fetch(`/api/songs/detect?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error('Could not search songs right now.');
  }
  return (await res.json()) as DetectSongResponse;
}

export async function fetchLyricsForAlternative(
  alt: SongAlternative,
  signal?: AbortSignal,
): Promise<{ lyricsText: string; hasSyncedLyrics: boolean; lyricsSource: string }> {
  const params = new URLSearchParams({
    title: alt.title,
    artist: alt.artist,
  });
  if (alt.lrclibId) {
    params.set('lrclibId', String(alt.lrclibId));
  }
  const res = await fetch(`/api/songs/lyrics?${params.toString()}`, { signal });
  if (!res.ok) {
    throw new Error('Could not load lyrics for that song.');
  }
  return (await res.json()) as {
    lyricsText: string;
    hasSyncedLyrics: boolean;
    lyricsSource: string;
  };
}
