import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Film,
  Pause,
  Play,
  Send,
  Shuffle,
  SkipForward,
  X,
} from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { CharadesSecret, GameRoom } from '../types/game';
import { buildMovieHint, drawRandomMovie, PACK_LABELS } from '../data/charadesData';
import {
  addGameMemory,
  getDisplayFirstName,
  getMembersList,
  subscribeToCharadesSecret,
  toMillis,
  updateGameRoom,
  writeCharadesSecret,
} from '../lib/roomService';
import {
  playCelebrateChime,
  playSoftPop,
  playSpinChime,
  playTick,
  playTimeUpChime,
} from '../lib/sound';

interface CharadesStageProps {
  room: GameRoom;
  user: User;
  onError: (msg: string) => void;
}

export const CharadesStage: React.FC<CharadesStageProps> = ({ room, user, onError }) => {
  const [secret, setSecret] = useState<CharadesSecret | null>(null);
  const [hideOnPhone, setHideOnPhone] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customClue, setCustomClue] = useState('');
  const [customActorUid, setCustomActorUid] = useState<string>(user.uid);
  const [saving, setSaving] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const lastTickRef = useRef<number | null>(null);

  const membersList = getMembersList(room);
  const activeTeam = room.teams[room.activeTeamIndex] || room.teams[0];
  const { charades } = room;
  const isOwner = room.ownerId === user.uid;
  const isActor = charades.actorUid === user.uid;
  const isSender = charades.senderUid === user.uid;
  const canReadSecret = charades.roundPhase === 'acting' && (isActor || isSender);
  const canControlTimer = isOwner || isActor || isSender;
  const canAwardDirectly = room.teamMode === 'single' || isOwner;
  const runSec = room.timerRunSeconds > 0 ? room.timerRunSeconds : room.timerSeconds;

  // Subscribe to actor-only secret document ONLY when authorized
  useEffect(() => {
    if (!canReadSecret) {
      setSecret(null);
      return;
    }
    const unsub = subscribeToCharadesSecret(
      room.code,
      (data) => setSecret(data),
      (err) => {
        onError(err instanceof Error ? err.message : 'Unable to read secret movie card.');
      },
    );
    return () => unsub();
  }, [room.code, canReadSecret, onError]);

  useEffect(() => {
    if (!room.members?.[customActorUid]) {
      setCustomActorUid(membersList[0]?.uid || user.uid);
    }
  }, [room.members, membersList, customActorUid, user.uid]);

  // Synchronized countdown timer
  useEffect(() => {
    if (charades.roundPhase !== 'acting' || !room.timerSeconds || room.timerSeconds <= 0) {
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
    const interval = window.setInterval(compute, 300);
    return () => window.clearInterval(interval);
  }, [charades.roundPhase, room.timerSeconds, runSec, room.timerStartedAt, room.timerPausedRemaining]);

  const isPaused = room.timerPausedRemaining !== null && room.timerPausedRemaining !== undefined;

  const handleDrawMovieForSelf = async (isSwap = false) => {
    if (saving) return;
    setSaving(true);
    try {
      const { movie, resetUsed } = drawRandomMovie(
        charades.selectedPacks,
        charades.usedMovieIds || [],
      );
      const nextUsed = resetUsed
        ? [movie.id]
        : [...(charades.usedMovieIds || []), movie.id].slice(-240);
      const actorName = getDisplayFirstName(user);
      const hint = buildMovieHint(movie.title, movie.category, movie.year);

      playSpinChime();

      await writeCharadesSecret({
        roomId: room.code,
        actorUid: user.uid,
        senderUid: user.uid,
        movieId: movie.id,
        title: movie.title,
        category: movie.category,
        year: movie.year,
        clue: movie.clue,
      });

      await updateGameRoom(room.code, {
        ...(isSwap
          ? {}
          : {
              timerRunSeconds: 0,
              timerStartedAt: null,
              timerPausedRemaining: null,
            }),
        charades: {
          ...charades,
          roundPhase: 'acting',
          actorUid: user.uid,
          actorName,
          senderUid: user.uid,
          movieHint: hint,
          revealedMovie: null,
          usedMovieIds: nextUsed,
          lastOutcome: null,
        },
      });
      setHideOnPhone(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to draw a movie right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendCustomMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = customTitle.trim().slice(0, 100);
    if (!title || saving) return;
    setSaving(true);
    try {
      const targetMember = room.members?.[customActorUid] || membersList[0];
      const actorUid = targetMember ? targetMember.uid : user.uid;
      const actorName = targetMember ? targetMember.name : getDisplayFirstName(user);
      const clue = customClue.trim().slice(0, 140) || 'Custom pick from the family!';
      const hint = buildMovieHint(title, 'custom', 0);

      playSpinChime();

      await writeCharadesSecret({
        roomId: room.code,
        actorUid,
        senderUid: user.uid,
        movieId: `custom-${Date.now()}`,
        title,
        category: 'custom',
        year: 0,
        clue,
      });

      await updateGameRoom(room.code, {
        timerRunSeconds: 0,
        timerStartedAt: null,
        timerPausedRemaining: null,
        charades: {
          ...charades,
          roundPhase: 'acting',
          actorUid,
          actorName,
          senderUid: user.uid,
          movieHint: hint,
          revealedMovie: null,
          lastOutcome: null,
        },
      });

      setCustomTitle('');
      setCustomClue('');
      setCustomModalOpen(false);
      setHideOnPhone(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to send custom movie right now.');
    } finally {
      setSaving(false);
    }
  };

  const canPauseResumeTimer = room.teamMode === 'single' || isOwner;

  const handleStartOrToggleTimer = async () => {
    if (!room.timerSeconds || !canControlTimer || saving) return;
    if (remaining === 0) return;
    setSaving(true);
    try {
      playSoftPop();
      if (!room.timerStartedAt && !isPaused) {
        await updateGameRoom(room.code, {
          timerRunSeconds: room.timerSeconds,
          timerStartedAt: serverTimestamp(),
          timerPausedRemaining: null,
        });
      } else if (isPaused && canPauseResumeTimer) {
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
      } else if (room.timerStartedAt && canPauseResumeTimer) {
        const elapsed = (Date.now() - toMillis(room.timerStartedAt)) / 1000;
        if (elapsed >= runSec) return;
        const rem = Math.min(runSec, Math.max(0, Math.floor(runSec - elapsed)));
        await updateGameRoom(room.code, {
          timerRunSeconds: rem,
          timerStartedAt: null,
          timerPausedRemaining: rem,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update timer right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinishRound = async (outcome: 'guessed' | 'skipped' | 'pending') => {
    if (saving || !secret) return;
    setSaving(true);
    try {
      const awardNow = outcome === 'guessed' && canAwardDirectly;
      const points = awardNow ? 10 : 0;
      const updatedTeams = awardNow
        ? room.teams.map((t, idx) =>
            idx === room.activeTeamIndex ? { ...t, score: t.score + points } : t,
          )
        : room.teams;

      if (awardNow) {
        playCelebrateChime();
      } else {
        playTimeUpChime();
      }

      await updateGameRoom(room.code, {
        teams: updatedTeams,
        timerRunSeconds: 0,
        timerStartedAt: null,
        timerPausedRemaining: null,
        charades: {
          ...charades,
          roundPhase: 'revealed',
          revealedMovie: {
            title: secret.title,
            category: secret.category,
            year: secret.year,
            clue: secret.clue,
          },
          lastOutcome: awardNow ? 'guessed' : outcome === 'guessed' ? 'pending' : outcome,
        },
      });

      if (outcome !== 'pending' && (awardNow || outcome === 'skipped')) {
        await addGameMemory({
          roomId: room.code,
          createdByUid: user.uid,
          createdByName: getDisplayFirstName(user),
          gameType: 'charades',
          teamName: activeTeam.name.slice(0, 32),
          teamColor: activeTeam.color,
          title: secret.title.slice(0, 100),
          detail: `${awardNow ? 'Guessed!' : 'Revealed'} · ${formatCategory(secret.category)}${secret.year ? ` (${secret.year})` : ''}`.slice(
            0,
            140,
          ),
          points,
          roundNumber: room.roundNumber,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to finish round right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleHostConfirmPendingAndNext = async (awardPoint: boolean) => {
    if (saving || !isOwner) return;
    setSaving(true);
    try {
      const nextTeamIndex = (room.activeTeamIndex + 1) % room.teams.length;
      const points = awardPoint ? 10 : 0;
      const updatedTeams = awardPoint
        ? room.teams.map((t, idx) =>
            idx === room.activeTeamIndex ? { ...t, score: t.score + points } : t,
          )
        : room.teams;

      if (awardPoint) {
        playCelebrateChime();
      } else {
        playSoftPop();
      }

      const revealed = charades.revealedMovie;
      await updateGameRoom(room.code, {
        teams: updatedTeams,
        activeTeamIndex: nextTeamIndex,
        roundNumber: room.roundNumber + 1,
        timerRunSeconds: 0,
        timerStartedAt: null,
        timerPausedRemaining: null,
        charades: {
          ...charades,
          roundPhase: 'waiting',
          actorUid: null,
          actorName: null,
          senderUid: null,
          movieHint: null,
          revealedMovie: null,
          lastOutcome: null,
        },
      });

      if (revealed) {
        await addGameMemory({
          roomId: room.code,
          createdByUid: user.uid,
          createdByName: getDisplayFirstName(user),
          gameType: 'charades',
          teamName: activeTeam.name.slice(0, 32),
          teamColor: activeTeam.color,
          title: revealed.title.slice(0, 100),
          detail: `${awardPoint ? 'Guessed!' : 'Revealed'} · ${formatCategory(revealed.category)}${revealed.year ? ` (${revealed.year})` : ''}`.slice(
            0,
            140,
          ),
          points,
          roundNumber: room.roundNumber + 1,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to advance round right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextRound = async () => {
    if (saving || (!isOwner && room.teamMode === 'multi')) return;
    setSaving(true);
    try {
      playSoftPop();
      const nextTeamIndex = (room.activeTeamIndex + 1) % room.teams.length;
      await updateGameRoom(room.code, {
        activeTeamIndex: nextTeamIndex,
        roundNumber: room.roundNumber + 1,
        timerRunSeconds: 0,
        timerStartedAt: null,
        timerPausedRemaining: null,
        charades: {
          ...charades,
          roundPhase: 'waiting',
          actorUid: null,
          actorName: null,
          senderUid: null,
          movieHint: null,
          revealedMovie: null,
          lastOutcome: null,
        },
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to start next round right now.');
    } finally {
      setSaving(false);
    }
  };

  const formatCategory = (cat: string): string => {
    if (cat === 'bollywood' || cat === 'hollywood' || cat === 'kids') {
      return PACK_LABELS[cat].label;
    }
    return 'Family Pick';
  };

  // ==================== PHASE 1: WAITING FOR ACTOR ====================
  if (charades.roundPhase === 'waiting') {
    return (
      <>
        <section className="stage-card" aria-label="Dumb Charades ready stage">
          <div className="turn-banner">
            <span className="team-dot" style={{ backgroundColor: activeTeam.color }} />
            {room.teamMode === 'single'
              ? `Round ${room.roundNumber} · Everyone Guessing`
              : `${activeTeam.name}'s Turn to Act`}
          </div>

          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 24,
              background: '#E2F2EF',
              color: '#1F7A6E',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Film size={34} />
          </div>

          <h2 className="font-display" style={{ fontSize: 'clamp(1.7rem, 5vw, 2.3rem)' }}>
            Ready for the next movie?
          </h2>
          <p className="last-action-note">
            Only the actor sees the secret title on their phone. Everyone else in every car sees just the word blocks and timer.
          </p>
        </section>

        <div className="stage-dock">
          <div className="stage-actions-row">
            <button
              id="charades-draw-btn"
              type="button"
              className="btn btn-teal btn-lg"
              onClick={() => handleDrawMovieForSelf(false)}
              disabled={saving}
            >
              <Play size={19} fill="currentColor" />
              I&apos;m Acting — Draw Movie
            </button>
            <button
              id="charades-custom-btn"
              type="button"
              className="btn btn-soft btn-lg"
              onClick={() => setCustomModalOpen(true)}
              disabled={saving}
            >
              <Send size={17} />
              Give Movie
            </button>
          </div>
        </div>

        {customModalOpen && (
          <div
            className="sheet-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setCustomModalOpen(false);
            }}
          >
            <form className="sheet-panel" onSubmit={handleSendCustomMovie}>
              <div className="sheet-head">
                <h3>Send a secret movie</h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setCustomModalOpen(false)}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="game-card-desc">
                Challenge the actor with your own movie pick — only you and the actor will see it.
              </p>

              {membersList.length > 1 && (
                <div className="field-group">
                  <label className="field-label" htmlFor="custom-actor-select">
                    Who will act this movie?
                  </label>
                  <select
                    id="custom-actor-select"
                    className="text-input"
                    value={customActorUid}
                    onChange={(e) => setCustomActorUid(e.target.value)}
                  >
                    {membersList.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.name} ({m.carLabel})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="field-group">
                <label className="field-label" htmlFor="custom-movie-title">
                  Movie Name
                </label>
                <input
                  id="custom-movie-title"
                  type="text"
                  className="text-input"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  maxLength={100}
                  placeholder="e.g. Dil Chahta Hai"
                  required
                  autoFocus
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="custom-movie-clue">
                  Optional tiny clue for the actor
                </label>
                <input
                  id="custom-movie-clue"
                  type="text"
                  className="text-input"
                  value={customClue}
                  onChange={(e) => setCustomClue(e.target.value)}
                  maxLength={140}
                  placeholder="e.g. Goa road trip, 3 friends"
                />
              </div>

              <button
                type="submit"
                className="btn btn-teal btn-lg btn-full"
                disabled={saving || !customTitle.trim()}
              >
                Send Secret Movie
              </button>
            </form>
          </div>
        )}
      </>
    );
  }

  // ==================== PHASE 2: ACTING LIVE ====================
  if (charades.roundPhase === 'acting') {
    const hint = charades.movieHint;
    const timerRunning = Boolean(room.timerStartedAt) && !isPaused;

    return (
      <>
        <section className="stage-card" aria-label="Dumb Charades live acting stage">
          <div className="turn-banner">
            <span className="team-dot" style={{ backgroundColor: activeTeam.color }} />
            {charades.actorName ? `${charades.actorName} is Acting` : `${activeTeam.name} Acting`}
          </div>

          {hint && (
            <div className="charades-meta-row">
              <span className="meta-chip">{formatCategory(hint.category)}</span>
              <span className="meta-chip">
                {hint.wordCount} {hint.wordCount === 1 ? 'Word' : 'Words'}
              </span>
              {hint.year > 0 && <span className="meta-chip">{hint.year}</span>}
            </div>
          )}

          {canReadSecret && secret ? (
            <div
              className={`secret-card ${hideOnPhone ? 'is-hidden' : ''}`}
              onClick={() => setHideOnPhone((prev) => !prev)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setHideOnPhone((prev) => !prev);
              }}
            >
              <span className="section-label">
                {hideOnPhone ? 'Hidden — Tap to Peek' : isActor ? 'Your Secret Movie' : 'Sent Secret Movie'}
              </span>
              {hideOnPhone ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 0' }}>
                  <Eye size={22} />
                  <strong>Tap card to peek at movie</strong>
                </div>
              ) : (
                <>
                  <div className="secret-card-title">{secret.title}</div>
                  {secret.clue && <p className="secret-card-clue">Cue: {secret.clue}</p>}
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: '#938578',
                      marginTop: 4,
                    }}
                  >
                    <EyeOff size={13} /> Tap card to hide if passing phone
                  </span>
                </>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <div className="charades-pattern" aria-label="Hidden movie word blanks">
                {hint?.letterPattern || '■■■■■'}
              </div>
              <p className="last-action-note">
                Watch {charades.actorName || 'the actor'} and shout your guesses!
              </p>
            </div>
          )}

          {remaining !== null &&
            ((!room.timerStartedAt && !isPaused && canControlTimer) ||
            ((Boolean(room.timerStartedAt) || isPaused) && canPauseResumeTimer && remaining > 0) ? (
              <button
                type="button"
                className={`timer-pill ${remaining <= 10 ? 'is-urgent' : ''}`}
                onClick={handleStartOrToggleTimer}
              >
                {timerRunning ? <Pause size={15} /> : <Play size={15} />}
                {!room.timerStartedAt && !isPaused
                  ? `Start ${room.timerSeconds}s Timer`
                  : `${remaining}s`}
              </button>
            ) : (
              <div className={`timer-pill ${remaining <= 10 ? 'is-urgent' : ''}`}>
                {!room.timerStartedAt && !isPaused
                  ? `${room.timerSeconds}s Ready`
                  : remaining === 0
                    ? "Time's up!"
                    : `${remaining}s`}
              </div>
            ))}

          {isActor && isSender && (
            <button
              type="button"
              onClick={() => handleDrawMovieForSelf(true)}
              disabled={saving}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.86rem',
                fontWeight: 700,
                color: '#685B50',
              }}
            >
              <Shuffle size={14} />
              Haven&apos;t seen it? Swap movie
            </button>
          )}
        </section>

        <div className="stage-dock">
          {canReadSecret && secret ? (
            canAwardDirectly ? (
              <div className="stage-actions-equal">
                <button
                  id="charades-guessed-btn"
                  type="button"
                  className="btn btn-teal btn-lg"
                  onClick={() => handleFinishRound('guessed')}
                  disabled={saving}
                >
                  <Check size={20} strokeWidth={2.8} />
                  Guessed It!
                </button>
                <button
                  id="charades-skip-btn"
                  type="button"
                  className="btn btn-soft btn-lg"
                  onClick={() => handleFinishRound('skipped')}
                  disabled={saving}
                >
                  <SkipForward size={18} />
                  Skip / Reveal
                </button>
              </div>
            ) : (
              <button
                id="charades-reveal-btn"
                type="button"
                className="btn btn-teal btn-lg btn-full"
                onClick={() => handleFinishRound('pending')}
                disabled={saving}
              >
                <Eye size={19} />
                Done — Reveal Movie to Everyone
              </button>
            )
          ) : (
            <p className="subtle-footer">
              {charades.actorName || 'The actor'} reveals the movie when time is up or guessed
            </p>
          )}
        </div>
      </>
    );
  }

  // ==================== PHASE 3: REVEALED ====================
  const revealed = charades.revealedMovie;
  const wasGuessed = charades.lastOutcome === 'guessed';
  const isPendingHost = charades.lastOutcome === 'pending';

  return (
    <>
      <section className="stage-card" aria-label="Dumb Charades reveal stage">
        <div className="turn-banner">
          <span className="team-dot" style={{ backgroundColor: activeTeam.color }} />
          {wasGuessed
            ? `${activeTeam.name} nailed it! +10 pts`
            : isPendingHost
              ? `Did ${activeTeam.name} guess it in time?`
              : 'Time to reveal!'}
        </div>

        <div className={`revealed-card ${wasGuessed || isPendingHost ? '' : 'is-skipped'}`}>
          <span className="section-label">The Movie Was</span>
          <div className="secret-card-title">{revealed?.title || 'Mystery Movie'}</div>
          {revealed && (
            <div className="charades-meta-row" style={{ marginTop: 4 }}>
              <span className="meta-chip">{formatCategory(revealed.category)}</span>
              {revealed.year > 0 && <span className="meta-chip">{revealed.year}</span>}
            </div>
          )}
        </div>
      </section>

      <div className="stage-dock">
        {isPendingHost ? (
          isOwner ? (
            <div className="stage-actions-equal">
              <button
                id="charades-confirm-award-btn"
                type="button"
                className="btn btn-teal btn-lg"
                onClick={() => handleHostConfirmPendingAndNext(true)}
                disabled={saving}
              >
                <Check size={20} strokeWidth={2.8} />
                Award +10 &amp; Next
              </button>
              <button
                id="charades-confirm-no-pts-btn"
                type="button"
                className="btn btn-soft btn-lg"
                onClick={() => handleHostConfirmPendingAndNext(false)}
                disabled={saving}
              >
                No Points · Next
              </button>
            </div>
          ) : (
            <p className="subtle-footer">
              Waiting for {room.ownerName} (Host) to confirm points &amp; start the next round
            </p>
          )
        ) : isOwner || room.teamMode === 'single' ? (
          <button
            id="charades-next-round-btn"
            type="button"
            className="btn btn-primary btn-lg btn-full"
            onClick={handleNextRound}
            disabled={saving}
          >
            Next Round
            <ArrowRight size={19} />
          </button>
        ) : (
          <p className="subtle-footer">
            Waiting for {room.ownerName} (Host) to start the next round
          </p>
        )}
      </div>
    </>
  );
};
