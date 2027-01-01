import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Play,
  Pause,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { GameRoom, LiveSingingState } from '../types/game';
import {
  clearLiveSinging,
  getDisplayFirstName,
  writeLiveSinging,
} from '../lib/roomService';
import {
  detectSongByQuery,
  fetchLyricsForAlternative,
  type SongAlternative,
} from '../lib/songApi';
import {
  extractEndingLetterFromLyrics,
  findBestMatchingLine,
  parseLyrics,
} from '../lib/lyrics';
import {
  SingingVoiceDetector,
  type VoiceLang,
  type VoiceModelProgress,
} from '../lib/voiceDetector';
import { playSoftPop } from '../lib/sound';

interface LiveLyricsOverlayProps {
  room: GameRoom;
  user: User;
  liveSinging: LiveSingingState | null;
  broadcasterOpen: boolean;
  canControlTurn: boolean;
  onCloseBroadcaster: () => void;
  onFinishWithSong: (songTitle: string, suggestedLetter: string | null) => void;
  onError: (msg: string) => void;
}

const LANG_OPTIONS: { code: VoiceLang; label: string }[] = [
  { code: 'hi', label: 'Hinglish' },
  { code: 'hi-Deva', label: 'हिंदी' },
  { code: 'en', label: 'English' },
];

export const LiveLyricsOverlay: React.FC<LiveLyricsOverlayProps> = ({
  room,
  user,
  liveSinging,
  broadcasterOpen,
  canControlTurn,
  onCloseBroadcaster,
  onFinishWithSong,
  onError,
}) => {
  const activeTeam = room.teams[room.activeTeamIndex] || room.teams[0];
  const me = room.members?.[user.uid];
  const myCar = me?.carLabel || 'Family Car';
  const myName = getDisplayFirstName(user);
  const isOwner = room.ownerId === user.uid;

  // Local singer/broadcaster states
  const [lang, setLang] = useState<VoiceLang>('hi');
  const [micActive, setMicActive] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [modelProgress, setModelProgress] = useState<VoiceModelProgress | null>(null);
  const [heardText, setHeardText] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [detectHint, setDetectHint] = useState<string | null>(null);

  const [songTitle, setSongTitle] = useState('');
  const [artistName, setArtistName] = useState('');
  const [albumName, setAlbumName] = useState('');
  const [artworkUrl, setArtworkUrl] = useState('');
  const [lyricsSource, setLyricsSource] = useState('');
  const [lyricsText, setLyricsText] = useState('');
  const [alternatives, setAlternatives] = useState<SongAlternative[]>([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(0);
  const [autoPace, setAutoPace] = useState(false);
  const [audienceExpanded, setAudienceExpanded] = useState(false);
  const [audienceMinimized, setAudienceMinimized] = useState(false);

  const detectorRef = useRef<SingingVoiceDetector | null>(null);
  const lastBroadcastMsRef = useRef<number>(0);
  const lastQuerySentRef = useRef<string>('');
  const detectTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeLineRef = useRef<HTMLButtonElement | HTMLDivElement | null>(null);

  // Refs to read latest values inside voice callbacks without stale closures
  const stateRef = useRef({
    songTitle,
    artistName,
    albumName,
    artworkUrl,
    lyricsSource,
    lyricsText,
    currentLineIndex,
    heardText,
    voiceActive,
  });
  stateRef.current = {
    songTitle,
    artistName,
    albumName,
    artworkUrl,
    lyricsSource,
    lyricsText,
    currentLineIndex,
    heardText,
    voiceActive,
  };

  const isLocalBroadcaster = broadcasterOpen;
  const remoteActive = Boolean(
    liveSinging && liveSinging.active && (!isLocalBroadcaster || liveSinging.broadcasterUid !== user.uid),
  );

  // Display source: local instant state while broadcasting, synced Firestore state for everyone else
  const displayedLyricsText = isLocalBroadcaster
    ? lyricsText
    : liveSinging?.lyricsText || '';
  const displayedLineIndex = isLocalBroadcaster
    ? currentLineIndex
    : liveSinging?.currentLineIndex || 0;

  const parsedLines = useMemo(() => parseLyrics(displayedLyricsText), [displayedLyricsText]);

  // Smoothly keep the highlighted lyric line centered inside the lyrics box
  useEffect(() => {
    if (activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [displayedLineIndex, parsedLines.length]);

  // Broadcast helper with throttling to keep Firestore updates crisp and economical
  const pushLiveState = useCallback(
    async (
      overrides: Partial<Omit<LiveSingingState, 'roomId' | 'updatedAt'>> = {},
      force = false,
    ) => {
      const now = Date.now();
      if (!force && now - lastBroadcastMsRef.current < 950) {
        return;
      }
      lastBroadcastMsRef.current = now;
      const s = stateRef.current;
      try {
        await writeLiveSinging({
          roomId: room.code,
          active: overrides.active ?? true,
          broadcasterUid: user.uid,
          broadcasterName: myName,
          carLabel: myCar,
          teamName: activeTeam.name,
          teamColor: activeTeam.color,
          isVoiceDetected: overrides.isVoiceDetected ?? s.voiceActive,
          heardText: overrides.heardText ?? s.heardText,
          songTitle: overrides.songTitle ?? s.songTitle,
          artistName: overrides.artistName ?? s.artistName,
          albumName: overrides.albumName ?? s.albumName,
          artworkUrl: overrides.artworkUrl ?? s.artworkUrl,
          lyricsSource: overrides.lyricsSource ?? s.lyricsSource,
          lyricsText: overrides.lyricsText ?? s.lyricsText,
          currentLineIndex: overrides.currentLineIndex ?? s.currentLineIndex,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (force && msg.includes('Missing or insufficient permissions')) {
          onError('Another player currently has the live mic — wait for them to finish or ask the host.');
          onCloseBroadcaster();
        }
      }
    },
    [room.code, user.uid, myName, myCar, activeTeam.name, activeTeam.color, onError, onCloseBroadcaster],
  );

  // Detect song + singer + lyrics from heard transcript or manual query
  const runSongDetection = useCallback(
    async (queryText: string, force = false) => {
      const trimmed = queryText.trim();
      if (trimmed.length < 2) return;
      if (!force && trimmed.toLowerCase() === lastQuerySentRef.current.toLowerCase()) {
        return;
      }
      lastQuerySentRef.current = trimmed;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      setSearching(true);
      setDetectHint(null);
      try {
        const res = await detectSongByQuery(
          trimmed,
          room.antakshari.currentLetter,
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;

        setAlternatives(res.alternatives || []);
        if (res.topMatch) {
          const m = res.topMatch;
          const lines = parseLyrics(m.lyricsText || '');
          const matchedLine = findBestMatchingLine(lines, stateRef.current.heardText || trimmed, 0) ?? 0;

          setSongTitle(m.title);
          setArtistName(m.artist);
          setAlbumName(m.album);
          setArtworkUrl(m.artworkUrl);
          setLyricsSource(m.lyricsSource);
          setLyricsText(m.lyricsText);
          setCurrentLineIndex(matchedLine);
          setAutoPace(false);

          await pushLiveState(
            {
              songTitle: m.title,
              artistName: m.artist,
              albumName: m.album,
              artworkUrl: m.artworkUrl,
              lyricsSource: m.lyricsSource,
              lyricsText: m.lyricsText,
              currentLineIndex: matchedLine,
            },
            true,
          );
        } else {
          setDetectHint('Keep singing a few more words, or type the song name below.');
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setDetectHint('Could not match yet — keep singing or search by title below.');
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [room.antakshari.currentLetter, pushLiveState],
  );

  // Start / stop Telegram TinyASR on-device engine when broadcaster overlay opens/closes
  const stopVoiceEngine = useCallback(async () => {
    if (detectTimerRef.current !== null) {
      window.clearTimeout(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    abortRef.current?.abort();
    if (detectorRef.current) {
      const det = detectorRef.current;
      detectorRef.current = null;
      await det.stop();
    }
    setMicActive(false);
    setVoiceActive(false);
    setAudioLevel(0);
    setModelProgress(null);
  }, []);

  const startVoiceEngine = useCallback(async () => {
    await stopVoiceEngine();
    setDetectHint(null);
    setSpeechSupported(true);

    const detector = new SingingVoiceDetector({
      onModelProgress: (progress) => {
        if (progress.stage === 'ready' || progress.stage === 'fallback') {
          setModelProgress(null);
        } else {
          setModelProgress(progress);
        }
      },
      onEngineReady: () => {
        setMicActive(true);
        setModelProgress(null);
      },
      onSpeechUnsupported: () => {
        setSpeechSupported(false);
      },
      onVoiceActivity: (isSpeaking, level) => {
        setAudioLevel(level);
        setVoiceActive((prev) => {
          if (prev !== isSpeaking) {
            void pushLiveState({ isVoiceDetected: isSpeaking }, false);
          }
          return isSpeaking;
        });
      },
      onTranscript: (fullText, latestChunk) => {
        const trimmed = fullText.slice(-210);
        setHeardText(trimmed);

        const s = stateRef.current;
        if (s.lyricsText) {
          const lines = parseLyrics(s.lyricsText);
          const matched = findBestMatchingLine(lines, latestChunk || trimmed, s.currentLineIndex);
          if (matched !== null && matched !== s.currentLineIndex) {
            setCurrentLineIndex(matched);
            void pushLiveState({ heardText: trimmed, currentLineIndex: matched }, true);
            return;
          }
        }

        void pushLiveState({ heardText: trimmed }, false);

        // Auto-detect song once singer has sung at least 2 meaningful words and no song locked yet
        if (!s.songTitle) {
          const words = trimmed.split(/\s+/).filter((w) => w.length >= 2);
          if (words.length >= 2) {
            if (detectTimerRef.current !== null) {
              window.clearTimeout(detectTimerRef.current);
            }
            detectTimerRef.current = window.setTimeout(() => {
              void runSongDetection(trimmed, false);
            }, 950);
          }
        }
      },
      onError: (msg) => {
        setDetectHint(msg);
      },
    });

    detectorRef.current = detector;
    await pushLiveState(
      {
        active: true,
        isVoiceDetected: false,
        heardText: '',
        songTitle: '',
        artistName: '',
        albumName: '',
        artworkUrl: '',
        lyricsSource: '',
        lyricsText: '',
        currentLineIndex: 0,
      },
      true,
    );
    await detector.start(lang);
  }, [lang, pushLiveState, runSongDetection, stopVoiceEngine]);

  // Open/close lifecycle for broadcaster
  useEffect(() => {
    if (!broadcasterOpen) {
      void stopVoiceEngine();
      return;
    }
    setHeardText('');
    setManualQuery('');
    setSongTitle('');
    setArtistName('');
    setAlbumName('');
    setArtworkUrl('');
    setLyricsSource('');
    setLyricsText('');
    setAlternatives([]);
    setCurrentLineIndex(0);
    setAutoPace(false);
    lastQuerySentRef.current = '';
    void startVoiceEngine();

    return () => {
      void stopVoiceEngine();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broadcasterOpen]);

  // Optional gentle auto-pace for LRC-timed or plain lyrics when toggled on
  useEffect(() => {
    if (!isLocalBroadcaster || !autoPace || parsedLines.length <= 1) return;
    if (currentLineIndex >= parsedLines.length - 1) {
      setAutoPace(false);
      return;
    }

    const cur = parsedLines[currentLineIndex];
    const next = parsedLines[currentLineIndex + 1];
    let delayMs = 3400;
    if (cur.timeMs !== null && next.timeMs !== null && next.timeMs > cur.timeMs) {
      delayMs = Math.max(1200, Math.min(9000, next.timeMs - cur.timeMs));
    }

    const t = window.setTimeout(() => {
      const nextIdx = Math.min(parsedLines.length - 1, currentLineIndex + 1);
      setCurrentLineIndex(nextIdx);
      void pushLiveState({ currentLineIndex: nextIdx }, true);
    }, delayMs);

    return () => window.clearTimeout(t);
  }, [isLocalBroadcaster, autoPace, currentLineIndex, parsedLines, pushLiveState]);

  const handleLanguageSwitch = (nextLang: VoiceLang) => {
    playSoftPop();
    setLang(nextLang);
    void detectorRef.current?.setLanguage(nextLang);
  };

  const handleSelectLine = async (idx: number) => {
    const clamped = Math.max(0, Math.min(parsedLines.length - 1, idx));
    setCurrentLineIndex(clamped);
    await pushLiveState({ currentLineIndex: clamped }, true);
  };

  const handleSelectAlternative = async (alt: SongAlternative) => {
    playSoftPop();
    setSearching(true);
    setSongTitle(alt.title);
    setArtistName(alt.artist);
    setAlbumName(alt.album);
    setArtworkUrl(alt.artworkUrl);
    setCurrentLineIndex(0);
    setAutoPace(false);
    try {
      const res = await fetchLyricsForAlternative(alt);
      setLyricsText(res.lyricsText);
      setLyricsSource(res.lyricsSource);
      await pushLiveState(
        {
          songTitle: alt.title,
          artistName: alt.artist,
          albumName: alt.album,
          artworkUrl: alt.artworkUrl,
          lyricsSource: res.lyricsSource,
          lyricsText: res.lyricsText,
          currentLineIndex: 0,
        },
        true,
      );
    } catch {
      onError('Could not load lyrics for that version.');
    } finally {
      setSearching(false);
    }
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    playSoftPop();
    await runSongDetection(manualQuery.trim(), true);
  };

  const handleResetSong = async () => {
    playSoftPop();
    detectorRef.current?.resetTranscript();
    lastQuerySentRef.current = '';
    setHeardText('');
    setSongTitle('');
    setArtistName('');
    setAlbumName('');
    setArtworkUrl('');
    setLyricsSource('');
    setLyricsText('');
    setAlternatives([]);
    setCurrentLineIndex(0);
    setAutoPace(false);
    setDetectHint(null);
    await pushLiveState(
      {
        heardText: '',
        songTitle: '',
        artistName: '',
        albumName: '',
        artworkUrl: '',
        lyricsSource: '',
        lyricsText: '',
        currentLineIndex: 0,
      },
      true,
    );
  };

  const handleStopAndClose = async () => {
    playSoftPop();
    await stopVoiceEngine();
    await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
      () => {},
    );
    onCloseBroadcaster();
  };

  const handleDoneAndPickLetter = async () => {
    const title = songTitle || heardText.slice(0, 60);
    const suggested = extractEndingLetterFromLyrics(parsedLines, currentLineIndex, title);
    await stopVoiceEngine();
    await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
      () => {},
    );
    onCloseBroadcaster();
    onFinishWithSong(title, suggested);
  };

  const handleDismissRemoteOverlay = async () => {
    if (!isOwner) return;
    playSoftPop();
    await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
      () => {},
    );
  };

  // ==================== VIEW 1: LOCAL SINGER / BROADCASTER OVERLAY ====================
  if (isLocalBroadcaster) {
    const barHeights = [0.45, 0.8, 1.0, 0.72, 0.92, 0.55, 0.38];

    return (
      <section className="lyrics-overlay" aria-label="Live song detection and lyrics">
        <div className="lyrics-overlay-head">
          <div className="lyrics-live-badge">
            <span
              className={`voice-bars ${voiceActive ? 'is-active' : ''}`}
              aria-hidden="true"
            >
              {barHeights.map((mult, i) => (
                <span
                  key={i}
                  className="voice-bar"
                  style={{
                    height: voiceActive
                      ? `${Math.max(24, Math.min(100, Math.round((0.35 + audioLevel * 0.9) * mult * 100)))}%`
                      : '24%',
                    backgroundColor: activeTeam.color,
                  }}
                />
              ))}
            </span>
            <span>
              {modelProgress
                ? modelProgress.stage === 'downloading'
                  ? `Loading voice pack (${modelProgress.percent}%)`
                  : 'Preparing voice...'
                : micActive
                  ? voiceActive
                    ? 'Hearing voice · Live to all cars'
                    : 'Listening for singing...'
                  : 'Starting mic...'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="lang-pills" role="group" aria-label="Singing language">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-pill ${lang === opt.code ? 'is-active' : ''}`}
                  onClick={() => handleLanguageSwitch(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              onClick={handleStopAndClose}
              aria-label="Close live lyrics"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* One-time on-device voice pack download / load indicator */}
        {modelProgress && (
          <div className="model-progress-box" role="status" aria-live="polite">
            <div className="model-progress-head">
              <span>{modelProgress.label}</span>
              <span>{modelProgress.percent}%</span>
            </div>
            <div className="model-progress-track">
              <div
                className="model-progress-fill"
                style={{
                  width: `${Math.max(4, Math.min(100, modelProgress.percent))}%`,
                  backgroundColor: activeTeam.color,
                }}
              />
            </div>
          </div>
        )}

        {/* Detected Song & Singer Card */}
        {songTitle ? (
          <div className="song-identity-card">
            {artworkUrl ? (
              <img src={artworkUrl} alt="" className="song-art-thumb" />
            ) : (
              <div className="song-art-fallback" style={{ backgroundColor: activeTeam.color }}>
                <Music size={22} />
              </div>
            )}
            <div className="song-identity-meta">
              <div className="song-identity-title">{songTitle}</div>
              <div className="song-identity-artist">
                {artistName}
                {albumName ? ` · ${albumName}` : ''}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34, flexShrink: 0 }}
              onClick={handleResetSong}
              title="Detect a different song"
              aria-label="Detect a different song"
            >
              <RotateCw size={15} />
            </button>
          </div>
        ) : (
          <div className="heard-whisper-box">
            <span className="heard-label">
              {searching
                ? 'Finding song & singer...'
                : heardText
                  ? 'Hearing:'
                  : speechSupported
                    ? `Sing a song starting with “${room.antakshari.currentLetter}”`
                    : 'Type a few words of the song below to sync lyrics to every car'}
            </span>
            {heardText && <p className="heard-text">“{heardText}”</p>}
            {detectHint && <p className="heard-hint">{detectHint}</p>}
          </div>
        )}

        {/* Alternate Song Picks (1-tap switch if another version matches better) */}
        {alternatives.length > 1 && (
          <div className="alt-song-strip" aria-label="Other matching songs">
            {alternatives.slice(0, 4).map((alt) => {
              const isCurrent =
                alt.title.toLowerCase() === songTitle.toLowerCase() &&
                alt.artist.toLowerCase() === artistName.toLowerCase();
              return (
                <button
                  key={alt.id}
                  type="button"
                  className={`alt-song-chip ${isCurrent ? 'is-active' : ''}`}
                  onClick={() => handleSelectAlternative(alt)}
                >
                  {alt.title} — {alt.artist.split(',')[0]}
                </button>
              );
            })}
          </div>
        )}

        {/* Live Synced Lyrics Stage */}
        {parsedLines.length > 0 ? (
          <div className="lyrics-scroll-stage" aria-label="Synced song lyrics">
            <div className="lyrics-toolbar">
              <span className="section-label">
                Tap any line to sync all cars ({currentLineIndex + 1}/{parsedLines.length})
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="mini-chip-btn"
                  onClick={() => setAutoPace((p) => !p)}
                >
                  {autoPace ? <Pause size={12} /> : <Play size={12} />}
                  {autoPace ? 'Pause Flow' : 'Auto-Flow'}
                </button>
                <button
                  type="button"
                  className="mini-chip-btn"
                  onClick={() => handleSelectLine(currentLineIndex - 1)}
                  disabled={currentLineIndex <= 0}
                  aria-label="Previous line"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="mini-chip-btn"
                  onClick={() => handleSelectLine(currentLineIndex + 1)}
                  disabled={currentLineIndex >= parsedLines.length - 1}
                  aria-label="Next line"
                >
                  <ChevronDown size={14} />
                </button>
              </div>
            </div>

            <div className="lyrics-lines-list">
              {parsedLines.map((line, idx) => {
                const isActive = idx === currentLineIndex;
                const isPast = idx < currentLineIndex;
                return (
                  <button
                    key={`${idx}-${line.text.slice(0, 14)}`}
                    ref={isActive ? (el) => { activeLineRef.current = el; } : undefined}
                    type="button"
                    className={`lyric-line-btn ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''}`}
                    style={isActive ? { color: activeTeam.color } : undefined}
                    onClick={() => handleSelectLine(idx)}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          songTitle &&
          !searching && (
            <p className="heard-hint" style={{ textAlign: 'center' }}>
              Song &amp; singer detected! No full lyrics found for this version — try another match above or keep singing.
            </p>
          )
        )}

        {/* Quick type / fallback search bar */}
        <form className="quick-song-search" onSubmit={handleManualSearch}>
          <input
            id="live-song-search-input"
            type="text"
            className="quick-song-input"
            value={manualQuery}
            onChange={(e) => setManualQuery(e.target.value)}
            maxLength={100}
            placeholder="Or type a song / lyric line..."
            aria-label="Search song or lyrics manually"
          />
          <button
            type="submit"
            className="btn btn-soft"
            style={{ height: 40, padding: '0 14px', fontSize: '0.86rem' }}
            disabled={searching || manualQuery.trim().length < 2}
          >
            <Search size={15} />
            Find
          </button>
        </form>

        {/* Bottom action row */}
        <div className="lyrics-footer-actions">
          {canControlTurn && songTitle ? (
            <button
              id="live-lyrics-finish-btn"
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleDoneAndPickLetter}
            >
              <Check size={17} strokeWidth={2.8} />
              Done Singing · Use “{songTitle.slice(0, 24)}”
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-outline btn-full"
              onClick={handleStopAndClose}
            >
              <MicOff size={16} />
              Stop Live Lyrics
            </button>
          )}
        </div>
      </section>
    );
  }

  // ==================== VIEW 2: REAL-TIME AUDIENCE OVERLAY (ALL OTHER CARS / TEAMS) ====================
  if (remoteActive && liveSinging) {
    if (audienceMinimized) {
      return (
        <button
          type="button"
          className="audience-pill-mini"
          onClick={() => setAudienceMinimized(false)}
        >
          <span
            className="live-pulse-dot"
            style={{ backgroundColor: liveSinging.teamColor || '#D96B27' }}
          />
          <span>
            <strong>{liveSinging.teamName}</strong> singing
            {liveSinging.songTitle ? ` “${liveSinging.songTitle}”` : '...'}
          </span>
          <Maximize2 size={14} />
        </button>
      );
    }

    const visibleIndices = audienceExpanded
      ? parsedLines.map((_, i) => i)
      : [displayedLineIndex - 1, displayedLineIndex, displayedLineIndex + 1, displayedLineIndex + 2].filter(
          (i) => i >= 0 && i < parsedLines.length,
        );

    return (
      <section className="lyrics-overlay lyrics-overlay--audience" aria-label="Live singing overlay">
        <div className="lyrics-overlay-head">
          <div className="lyrics-live-badge">
            <span
              className={`voice-bars ${liveSinging.isVoiceDetected ? 'is-active' : ''}`}
              aria-hidden="true"
            >
              {[0.5, 0.9, 1.0, 0.7, 0.85].map((mult, i) => (
                <span
                  key={i}
                  className="voice-bar"
                  style={{
                    height: liveSinging.isVoiceDetected ? `${Math.round(mult * 95)}%` : '24%',
                    backgroundColor: liveSinging.teamColor || '#D96B27',
                  }}
                />
              ))}
            </span>
            <span>
              <strong>{liveSinging.teamName}</strong> · {liveSinging.broadcasterName}
              {liveSinging.carLabel ? ` (${liveSinging.carLabel})` : ''}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {parsedLines.length > 4 && (
              <button
                type="button"
                className="mini-chip-btn"
                onClick={() => setAudienceExpanded((e) => !e)}
              >
                {audienceExpanded ? 'Compact' : 'Full Lyrics'}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              onClick={() => setAudienceMinimized(true)}
              aria-label="Minimize lyrics overlay"
              title="Minimize"
            >
              <Minimize2 size={14} />
            </button>
            {isOwner && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 32, height: 32 }}
                onClick={handleDismissRemoteOverlay}
                aria-label="End live overlay for room"
                title="End live overlay"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        {liveSinging.songTitle ? (
          <div className="song-identity-card">
            {liveSinging.artworkUrl ? (
              <img src={liveSinging.artworkUrl} alt="" className="song-art-thumb" />
            ) : (
              <div
                className="song-art-fallback"
                style={{ backgroundColor: liveSinging.teamColor || '#D96B27' }}
              >
                <Music size={22} />
              </div>
            )}
            <div className="song-identity-meta">
              <div className="song-identity-title">{liveSinging.songTitle}</div>
              <div className="song-identity-artist">
                {liveSinging.artistName}
                {liveSinging.albumName ? ` · ${liveSinging.albumName}` : ''}
              </div>
            </div>
          </div>
        ) : (
          <div className="heard-whisper-box">
            <span className="heard-label">
              <Mic size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Listening to {liveSinging.broadcasterName} sing...
            </span>
            {liveSinging.heardText && (
              <p className="heard-text">“{liveSinging.heardText}”</p>
            )}
          </div>
        )}

        {parsedLines.length > 0 && (
          <div
            className={`lyrics-lines-list ${audienceExpanded ? 'is-expanded' : 'is-spotlight'}`}
            aria-live="polite"
          >
            {visibleIndices.map((idx) => {
              const line = parsedLines[idx];
              const isActive = idx === displayedLineIndex;
              const isPast = idx < displayedLineIndex;
              return (
                <div
                  key={`${idx}-${line.text.slice(0, 14)}`}
                  ref={isActive ? (el) => { activeLineRef.current = el; } : undefined}
                  className={`lyric-line-display ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''}`}
                  style={isActive ? { color: liveSinging.teamColor || '#D96B27' } : undefined}
                >
                  {line.text}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return null;
};
