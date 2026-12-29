import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Lightbulb,
  Mic,
  Pause,
  Play,
  RotateCw,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { GameRoom, LiveSingingState } from '../types/game';
import {
  ANTAKSHARI_THEMES,
  extractLastSingableLetter,
  getLetterEntry,
  pickRandomLetter,
  SINGABLE_LETTERS,
} from '../data/antakshariData';
import {
  addGameMemory,
  clearLiveSinging,
  getDisplayFirstName,
  subscribeToLiveSinging,
  toMillis,
  updateGameRoom,
} from '../lib/roomService';
import {
  playCelebrateChime,
  playSoftPop,
  playSpinChime,
  playTick,
  playTimeUpChime,
} from '../lib/sound';
import { LiveLyricsOverlay } from './LiveLyricsOverlay';

interface AntakshariStageProps {
  room: GameRoom;
  user: User;
  onError: (msg: string) => void;
}

export const AntakshariStage: React.FC<AntakshariStageProps> = ({ room, user, onError }) => {
  const [showHints, setShowHints] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [songInput, setSongInput] = useState('');
  const [preferredLetter, setPreferredLetter] = useState<string | null>(null);
  const [broadcasterOpen, setBroadcasterOpen] = useState(false);
  const [liveSinging, setLiveSinging] = useState<LiveSingingState | null>(null);
  const [saving, setSaving] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const lastTickRef = useRef<number | null>(null);

  const activeTeam = room.teams[room.activeTeamIndex] || room.teams[0];
  const me = room.members?.[user.uid];
  const myCar = me?.carLabel || 'Family Car';
  const letterEntry = getLetterEntry(room.antakshari.currentLetter);
  const suggestedLetter = extractLastSingableLetter(songInput) || preferredLetter;
  const isOwner = room.ownerId === user.uid;
  const canControlTurn = room.teamMode === 'single' || isOwner;
  const runSec = room.timerRunSeconds > 0 ? room.timerRunSeconds : room.timerSeconds;

  useEffect(() => {
    const unsub = subscribeToLiveSinging(
      room.code,
      (state) => setLiveSinging(state),
      () => {
        // Non-fatal: room continues cleanly without live lyrics overlay
      },
    );
    return () => unsub();
  }, [room.code]);

  useEffect(() => {
    setShowHints(false);
    setBroadcasterOpen(false);
  }, [room.antakshari.currentLetter, room.roundNumber]);

  useEffect(() => {
    if (!room.timerSeconds || room.timerSeconds <= 0) {
      setRemaining(null);
      return;
    }

    if (room.timerPausedRemaining !== null && room.timerPausedRemaining !== undefined) {
      setRemaining(Math.min(room.timerSeconds, Math.max(0, Math.ceil(room.timerPausedRemaining))));
      return;
    }

    if (!room.timerStartedAt) {
      setRemaining(room.timerSeconds);
      return;
    }

    const startedMs = toMillis(room.timerStartedAt);
    const compute = () => {
      const elapsedSec = (Date.now() - startedMs) / 1000;
      const left = Math.min(runSec, Math.max(0, Math.ceil(runSec - elapsedSec)));
      setRemaining(left);
      if (left !== lastTickRef.current) {
        lastTickRef.current = left;
        if (left > 0 && left <= 5) {
          playTick();
        } else if (left === 0) {
          playTimeUpChime();
        }
      }
    };

    compute();
    const timer = window.setInterval(compute, 300);
    return () => window.clearInterval(timer);
  }, [room.timerSeconds, runSec, room.timerStartedAt, room.timerPausedRemaining]);

  const isPaused = room.timerPausedRemaining !== null && room.timerPausedRemaining !== undefined;

  const handleTogglePause = async () => {
    if (!room.timerSeconds || !canControlTurn || saving) return;
    if (remaining === 0) return;
    setSaving(true);
    try {
      playSoftPop();
      if (isPaused) {
        const rem = Math.min(
          room.timerSeconds,
          Math.floor(room.timerPausedRemaining ?? 0),
        );
        if (rem <= 0) return;
        await updateGameRoom(room.code, {
          timerRunSeconds: rem,
          timerStartedAt: serverTimestamp(),
          timerPausedRemaining: null,
        });
      } else if (room.timerStartedAt) {
        const elapsed = (Date.now() - toMillis(room.timerStartedAt)) / 1000;
        const rem = Math.min(runSec, Math.max(0, Math.floor(runSec - elapsed)));
        if (elapsed >= runSec) return;
        await updateGameRoom(room.code, {
          timerRunSeconds: rem,
          timerStartedAt: null,
          timerPausedRemaining: rem,
        });
      } else {
        await updateGameRoom(room.code, {
          timerRunSeconds: room.timerSeconds,
          timerStartedAt: serverTimestamp(),
          timerPausedRemaining: null,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update timer right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleSpinNewLetter = async () => {
    if (saving || !canControlTurn) return;
    setSaving(true);
    try {
      const next = pickRandomLetter(room.antakshari.currentLetter);
      playSpinChime();
      await updateGameRoom(room.code, {
        timerRunSeconds: room.timerSeconds > 0 ? room.timerSeconds : 0,
        timerStartedAt: room.timerSeconds > 0 ? serverTimestamp() : null,
        timerPausedRemaining: null,
        antakshari: {
          ...room.antakshari,
          currentLetter: next,
          lastAction: `Fresh letter spun: ${next}`,
        },
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to spin letter right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleTheme = async () => {
    if (saving || !canControlTurn) return;
    setSaving(true);
    try {
      const currentIdx = ANTAKSHARI_THEMES.indexOf(room.antakshari.themePrompt || '');
      const nextTheme = ANTAKSHARI_THEMES[(currentIdx + 1) % ANTAKSHARI_THEMES.length];
      playSoftPop();
      await updateGameRoom(room.code, {
        antakshari: {
          ...room.antakshari,
          themePrompt: nextTheme,
          lastAction: nextTheme ? `Theme twist: ${nextTheme}` : 'Back to classic open Antakshari',
        },
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update theme right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteSong = async (nextLetter: string) => {
    if (saving || !canControlTurn) return;
    setSaving(true);
    try {
      const cleanSong = songInput.trim().slice(0, 90);
      const nextTeamIndex = (room.activeTeamIndex + 1) % room.teams.length;
      const updatedTeams = room.teams.map((t, idx) =>
        idx === room.activeTeamIndex ? { ...t, score: t.score + 10 } : t,
      );
      const nextStreak = room.antakshari.streak + 1;
      const summary = cleanSong
        ? `${activeTeam.name} sang "${cleanSong}" → ${nextLetter}`
        : `${activeTeam.name} sang a "${room.antakshari.currentLetter}" song → ${nextLetter}`;

      playCelebrateChime();

      await updateGameRoom(room.code, {
        teams: updatedTeams,
        activeTeamIndex: nextTeamIndex,
        roundNumber: room.roundNumber + 1,
        timerRunSeconds: room.timerSeconds > 0 ? room.timerSeconds : 0,
        timerStartedAt: room.timerSeconds > 0 ? serverTimestamp() : null,
        timerPausedRemaining: null,
        antakshari: {
          ...room.antakshari,
          currentLetter: nextLetter,
          streak: nextStreak,
          usedSongCount: room.antakshari.usedSongCount + 1,
          lastAction: summary.slice(0, 140),
        },
      });

      await addGameMemory({
        roomId: room.code,
        createdByUid: user.uid,
        createdByName: getDisplayFirstName(user),
        gameType: 'antakshari',
        teamName: activeTeam.name.slice(0, 32),
        teamColor: activeTeam.color,
        title: cleanSong || `Song starting with "${room.antakshari.currentLetter}"`,
        detail: `${room.antakshari.currentLetter} → ${nextLetter}${room.antakshari.themePrompt ? ` · ${room.antakshari.themePrompt}` : ''}`.slice(
          0,
          140,
        ),
        points: 10,
        roundNumber: room.roundNumber + 1,
      });

      if (liveSinging?.active) {
        await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
          () => {},
        );
      }

      setSongInput('');
      setPreferredLetter(null);
      setBroadcasterOpen(false);
      setPickerOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save song turn right now.');
    } finally {
      setSaving(false);
    }
  };

  const handlePassTurn = async () => {
    if (saving || !canControlTurn) return;
    setSaving(true);
    try {
      playSoftPop();
      const nextTeamIndex = (room.activeTeamIndex + 1) % room.teams.length;
      const nextLetter =
        room.teamMode === 'single'
          ? pickRandomLetter(room.antakshari.currentLetter)
          : room.antakshari.currentLetter;
      await updateGameRoom(room.code, {
        activeTeamIndex: nextTeamIndex,
        roundNumber: room.roundNumber + 1,
        timerRunSeconds: room.timerSeconds > 0 ? room.timerSeconds : 0,
        timerStartedAt: room.timerSeconds > 0 ? serverTimestamp() : null,
        timerPausedRemaining: null,
        antakshari: {
          ...room.antakshari,
          currentLetter: nextLetter,
          streak: 0,
          lastAction:
            room.teamMode === 'single'
              ? `Skipped — fresh letter ${nextLetter}!`
              : `${activeTeam.name} passed — ${room.teams[nextTeamIndex].name} takes "${nextLetter}"`,
        },
      });
      if (liveSinging?.active) {
        await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
          () => {},
        );
      }
      setBroadcasterOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to pass turn right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenNextLetterPicker = () => {
    playSoftPop();
    if (!songInput && liveSinging?.songTitle) {
      setSongInput(liveSinging.songTitle.slice(0, 90));
    }
    setPickerOpen(true);
  };

  const showLiveOverlay =
    broadcasterOpen ||
    Boolean(liveSinging && liveSinging.active && liveSinging.broadcasterUid !== user.uid);

  return (
    <>
      <section className="stage-card" aria-label="Antakshari live stage">
        <div className="turn-banner">
          <span className="team-dot" style={{ backgroundColor: activeTeam.color }} />
          {room.teamMode === 'single'
            ? `Everyone Together · Streak ${room.antakshari.streak}`
            : `${activeTeam.name}'s Turn to Sing`}
        </div>

        {room.antakshari.themePrompt && (
          <div className="theme-banner">
            <Sparkles size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            Theme: {room.antakshari.themePrompt}
          </div>
        )}

        <div
          className={`letter-stage ${showLiveOverlay ? 'is-compact' : ''}`}
          onClick={canControlTurn ? handleSpinNewLetter : undefined}
          role={canControlTurn ? 'button' : undefined}
          tabIndex={canControlTurn ? 0 : undefined}
          onKeyDown={(e) => {
            if (canControlTurn && (e.key === 'Enter' || e.key === ' ')) handleSpinNewLetter();
          }}
          title={canControlTurn ? 'Tap letter to spin a fresh letter' : undefined}
          style={!canControlTurn ? { cursor: 'default' } : undefined}
        >
          <span
            key={`${room.antakshari.currentLetter}-${room.roundNumber}`}
            className="giant-letter"
            style={{ color: activeTeam.color }}
          >
            {letterEntry.letter}
          </span>
          {letterEntry.hindi && (
            <span className="giant-letter-hindi">{letterEntry.hindi}</span>
          )}
        </div>

        {remaining !== null &&
          (canControlTurn ? (
            <button
              type="button"
              className={`timer-pill ${remaining <= 10 ? 'is-urgent' : ''}`}
              onClick={handleTogglePause}
              aria-label={isPaused ? 'Resume timer' : 'Pause timer'}
            >
              {isPaused ? <Play size={15} /> : <Pause size={15} />}
              {remaining === 0 ? "Time's up!" : `${remaining}s`}
            </button>
          ) : (
            <div className={`timer-pill ${remaining <= 10 ? 'is-urgent' : ''}`}>
              {remaining === 0 ? "Time's up!" : `${remaining}s`}
            </div>
          ))}

        {/* Live Voice Detection & Multi-Car Synced Lyrics Overlay */}
        <LiveLyricsOverlay
          room={room}
          user={user}
          liveSinging={liveSinging}
          broadcasterOpen={broadcasterOpen}
          canControlTurn={canControlTurn}
          onCloseBroadcaster={() => setBroadcasterOpen(false)}
          onFinishWithSong={(detectedTitle, detectedLetter) => {
            setSongInput(detectedTitle.slice(0, 90));
            setPreferredLetter(detectedLetter);
            setPickerOpen(true);
          }}
          onError={onError}
        />

        {!showLiveOverlay && (
          <p className="last-action-note">{room.antakshari.lastAction}</p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
          {!broadcasterOpen && (() => {
            const otherActive = Boolean(
              liveSinging && liveSinging.active && liveSinging.broadcasterUid !== user.uid,
            );
            const otherFresh =
              otherActive && liveSinging
                ? Date.now() - toMillis(liveSinging.updatedAt) <= 15000
                : false;
            const canTakeMic =
              !otherActive || room.teamMode === 'single' || isOwner || !otherFresh;

            if (!canTakeMic && liveSinging) {
              return (
                <span className="meta-chip">
                  <Mic size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  {liveSinging.broadcasterName} has the mic
                </span>
              );
            }

            return (
              <button
                id="antakshari-live-lyrics-btn"
                type="button"
                className="live-mic-pill"
                onClick={() => {
                  playSoftPop();
                  setBroadcasterOpen(true);
                }}
              >
                <Mic size={15} />
                {otherActive ? 'Take Mic & Detect Lyrics' : 'Sing & Show Live Lyrics'}
              </button>
            );
          })()}

          <button
            type="button"
            onClick={() => setShowHints((prev) => !prev)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.86rem',
              fontWeight: 700,
              color: '#685B50',
            }}
          >
            <Lightbulb size={15} />
            {showHints ? 'Hide song ideas' : 'Need a song idea?'}
          </button>

          {canControlTurn && (
            <>
              <button
                type="button"
                onClick={handleCycleTheme}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  color: '#1F7A6E',
                }}
              >
                <Sparkles size={15} />
                {room.antakshari.themePrompt ? 'Next theme twist' : 'Add theme twist'}
              </button>

              <button
                type="button"
                onClick={handleSpinNewLetter}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  color: '#685B50',
                }}
              >
                <RotateCw size={14} />
                New letter
              </button>
            </>
          )}
        </div>

        {showHints && (
          <div className="hint-box">
            {letterEntry.hints.map((song) => (
              <span key={song} className="hint-item">
                ♪ {song}
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="stage-dock">
        {canControlTurn ? (
          <div className="stage-actions-row">
            <button
              id="antakshari-sang-btn"
              type="button"
              className="btn btn-primary btn-lg"
              onClick={handleOpenNextLetterPicker}
              disabled={saving}
            >
              <Check size={20} strokeWidth={2.8} />
              We Sang It! Pick Next Letter
            </button>
            <button
              id="antakshari-pass-btn"
              type="button"
              className="btn btn-soft btn-lg"
              onClick={handlePassTurn}
              disabled={saving}
            >
              <SkipForward size={18} />
              Pass
            </button>
          </div>
        ) : (
          <p className="subtle-footer">
            Sing along or tap <strong>Sing &amp; Show Live Lyrics</strong> · {room.ownerName} (Host) updates scores
          </p>
        )}
      </div>

      {pickerOpen && canControlTurn && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerOpen(false);
          }}
        >
          <div className="sheet-panel" role="dialog" aria-label="Pick ending letter">
            <div className="sheet-head">
              <h3>Which letter did the song end on?</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setPickerOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="song-memory-input">
                Song or last line sung (optional — saves to trip playlist!)
              </label>
              <input
                id="song-memory-input"
                type="text"
                className="text-input"
                value={songInput}
                onChange={(e) => setSongInput(e.target.value)}
                maxLength={90}
                placeholder="e.g. Mere Sapno Ki Rani"
                autoFocus
              />
            </div>

            {suggestedLetter && (
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={() => handleCompleteSong(suggestedLetter)}
                disabled={saving}
              >
                Use Detected Letter “{suggestedLetter}” (+10 pts)
              </button>
            )}

            <div className="letter-grid">
              {SINGABLE_LETTERS.map((item) => (
                <button
                  key={item.letter}
                  type="button"
                  className={`letter-tile ${suggestedLetter === item.letter ? 'is-suggested' : ''}`}
                  onClick={() => handleCompleteSong(item.letter)}
                  disabled={saving}
                >
                  <span>{item.letter}</span>
                  <span className="letter-tile-sub">{item.hindi.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
