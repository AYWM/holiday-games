import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Copy,
  History,
  Music,
  SlidersHorizontal,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { GameMemory, GameRoom, GameType } from '../types/game';
import {
  clearLiveSinging,
  deleteGameRoom,
  formatRoomCode,
  getDisplayFirstName,
  getMembersList,
  sendRoomReaction,
  toMillis,
  updateGameRoom,
} from '../lib/roomService';
import { isSoundMuted, playSoftPop, setSoundMuted } from '../lib/sound';
import { pickRandomLetter } from '../data/antakshariData';
import { AntakshariStage } from './AntakshariStage';
import { CharadesStage } from './CharadesStage';

interface RoomStageProps {
  room: GameRoom;
  memories: GameMemory[];
  user: User;
  onExitRoom: () => void;
  onError: (msg: string) => void;
}

const CHEERS = ['👏', '🎶', '😂', '🔥'];

export const RoomStage: React.FC<RoomStageProps> = ({
  room,
  memories,
  user,
  onExitRoom,
  onError,
}) => {
  const [muted, setMuted] = useState(isSoundMuted());
  const [copied, setCopied] = useState(false);
  const [drawer, setDrawer] = useState<'none' | 'menu' | 'memories' | 'people'>('none');
  const [activeToast, setActiveToast] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const membersList = getMembersList(room);
  const me = room.members?.[user.uid];
  const myCar = me?.carLabel || 'Family Car';
  const isOwner = room.ownerId === user.uid;

  // Surface fresh cross-car emoji cheers briefly
  useEffect(() => {
    const r = room.lastReaction;
    if (!r) return;
    if (Date.now() - toMillis(r.sentAt) > 6000) return;
    setActiveToast(`${r.emoji} ${r.senderName}${r.carLabel ? ` · ${r.carLabel}` : ''}`);
    const t = window.setTimeout(() => setActiveToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [room.lastReaction]);

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      playSoftPop();
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setActiveToast(`Share code: ${room.code}`);
      window.setTimeout(() => setActiveToast(null), 3000);
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    if (!next) playSoftPop();
  };

  const handleCheer = async (emoji: string) => {
    playSoftPop();
    try {
      await sendRoomReaction(room.code, emoji, user.uid, getDisplayFirstName(user), myCar);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to send cheer right now.');
    }
  };

  const handleSwitchGame = async (target: GameType) => {
    if (!isOwner) return;
    if (target === room.gameType) {
      setDrawer('none');
      return;
    }
    playSoftPop();
    const freshLetter = pickRandomLetter();
    const startTimer = target === 'antakshari' && room.timerSeconds > 0;
    const activeTeam = room.teams[room.activeTeamIndex] || room.teams[0];
    try {
      if (room.gameType === 'antakshari') {
        await clearLiveSinging(room.code, user, activeTeam.name, activeTeam.color, myCar).catch(
          () => {},
        );
      }
      await updateGameRoom(room.code, {
        gameType: target,
        timerRunSeconds: startTimer ? room.timerSeconds : 0,
        timerStartedAt: startTimer ? serverTimestamp() : null,
        timerPausedRemaining: null,
        antakshari:
          target === 'antakshari'
            ? {
                ...room.antakshari,
                currentLetter: freshLetter,
                lastAction: `Switched to Antakshari · Letter ${freshLetter}`,
              }
            : room.antakshari,
        charades: {
          ...room.charades,
          roundPhase: 'waiting',
          actorUid: null,
          actorName: null,
          senderUid: null,
          movieHint: null,
          revealedMovie: null,
          lastOutcome: null,
        },
      });
      setDrawer('none');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to switch game right now.');
    }
  };

  const handleChangeTimer = async (sec: number) => {
    if (!isOwner || sec === room.timerSeconds) return;
    playSoftPop();
    const startNow = sec > 0 && room.gameType === 'antakshari';
    try {
      await updateGameRoom(room.code, {
        timerSeconds: sec,
        timerRunSeconds: startNow ? sec : 0,
        timerStartedAt: startNow ? serverTimestamp() : null,
        timerPausedRemaining: null,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update timer right now.');
    }
  };

  const handleResetScores = async () => {
    if (!isOwner) return;
    playSoftPop();
    try {
      await updateGameRoom(room.code, {
        teams: room.teams.map((t) => ({ ...t, score: 0 })),
        roundNumber: 1,
        activeTeamIndex: 0,
        antakshari: { ...room.antakshari, streak: 0 },
      });
      setDrawer('none');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to reset scores right now.');
    }
  };

  const handleResetStuckCharades = async () => {
    playSoftPop();
    try {
      await updateGameRoom(room.code, {
        timerRunSeconds: 0,
        timerStartedAt: null,
        timerPausedRemaining: null,
        charades: {
          ...room.charades,
          roundPhase: 'waiting',
          actorUid: null,
          actorName: null,
          senderUid: null,
          movieHint: null,
          revealedMovie: null,
          lastOutcome: null,
        },
      });
      setDrawer('none');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to reset turn right now.');
    }
  };

  const handleDeleteRoom = async () => {
    if (!isOwner || deleting) return;
    setDeleting(true);
    try {
      await deleteGameRoom(room.code);
      onExitRoom();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete room right now.');
    } finally {
      setDeleting(false);
    }
  };

  const uniqueCars = Array.from(new Set(membersList.map((m) => m.carLabel).filter(Boolean)));

  return (
    <div className="stage-shell">
      {activeToast && (
        <div className="reaction-toast" role="status" aria-live="polite">
          {activeToast}
        </div>
      )}

      {/* Slim, calm top bar */}
      <header className="stage-bar">
        <div className="stage-bar-left">
          <button
            type="button"
            className="icon-btn"
            onClick={onExitRoom}
            aria-label="Back to Home"
          >
            <ArrowLeft size={18} />
          </button>
          <button
            id="copy-room-code-btn"
            type="button"
            className="stage-room-pill"
            onClick={handleCopyInvite}
            title="Tap to copy invite link for other cars"
          >
            <span>{formatRoomCode(room.code)}</span>
            {copied ? <Check size={14} color="#1F7A6E" /> : <Copy size={14} />}
          </button>
        </div>

        <div className="stage-bar-right">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setDrawer('memories')}
            aria-label="Trip playlist and history"
            title="Songs & movies played"
          >
            <History size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button
            id="room-menu-btn"
            type="button"
            className="icon-btn"
            onClick={() => setDrawer('menu')}
            aria-label="Room controls"
          >
            <SlidersHorizontal size={18} />
          </button>
        </div>
      </header>

      {/* Slim score ribbon */}
      <div className="score-ribbon" aria-label="Live scores">
        {room.teams.map((team, idx) => {
          const isTurn = idx === room.activeTeamIndex;
          return (
            <div
              key={team.id}
              className={`score-pill ${isTurn ? 'is-turn' : ''}`}
              style={isTurn ? { borderColor: team.color } : undefined}
            >
              <span className="team-dot" style={{ backgroundColor: team.color }} />
              <span>{team.name}</span>
              <span className="score-num">{team.score}</span>
            </div>
          );
        })}
      </div>

      {/* Main minimalist game stage */}
      {room.gameType === 'antakshari' ? (
        <AntakshariStage room={room} user={user} onError={onError} />
      ) : (
        <CharadesStage room={room} user={user} onError={onError} />
      )}

      {/* Lightweight live cheers & multi-car presence */}
      <div className="cheer-row">
        <div className="cheer-buttons" aria-label="Send live reaction to all cars">
          {CHEERS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="cheer-btn"
              onClick={() => handleCheer(emoji)}
              aria-label={`Send ${emoji} cheer`}
            >
              {emoji}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="cars-online-btn"
          onClick={() => setDrawer('people')}
        >
          <span className="live-dot" />
          <Users size={13} />
          {membersList.length} · {uniqueCars.length} {uniqueCars.length === 1 ? 'spot' : 'cars'}
        </button>
      </div>

      {/* ==================== DRAWER: ROOM CONTROLS ==================== */}
      {drawer === 'menu' && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawer('none');
          }}
        >
          <div className="sheet-panel" role="dialog" aria-label="Room controls">
            <div className="sheet-head">
              <h3>{room.name}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawer('none')}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="field-group">
              <span className="field-label">Invite Other Cars</span>
              <button
                type="button"
                className="btn btn-outline btn-full"
                onClick={handleCopyInvite}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Invite Link Copied!' : `Copy Invite Link (${formatRoomCode(room.code)})`}
              </button>
            </div>

            {isOwner ? (
              <>
                <div className="field-group">
                  <span className="field-label">Switch Game (Keeps Scores &amp; Cars!)</span>
                  <div className="segmented">
                    <button
                      type="button"
                      className={`segmented-btn ${room.gameType === 'antakshari' ? 'is-active' : ''}`}
                      onClick={() => handleSwitchGame('antakshari')}
                    >
                      <Music size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                      Antakshari
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${room.gameType === 'charades' ? 'is-active' : ''}`}
                      onClick={() => handleSwitchGame('charades')}
                    >
                      <Clapperboard size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                      Dumb Charades
                    </button>
                  </div>
                </div>

                <div className="field-group">
                  <span className="field-label">Turn Timer</span>
                  <div className="pill-row">
                    {[0, 30, 45, 60, 90].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`toggle-pill ${room.timerSeconds === sec ? 'is-active' : ''}`}
                        onClick={() => handleChangeTimer(sec)}
                      >
                        {sec === 0 ? 'Off' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <p className="game-card-desc">
                Room host ({room.ownerName}) manages game switching, turn timers, and score resets.
              </p>
            )}

            <div className="list-stack">
              {room.gameType === 'charades' &&
                room.charades.roundPhase === 'acting' &&
                (isOwner ||
                  (room.teamMode === 'single' &&
                    (room.charades.actorUid === user.uid ||
                      room.charades.senderUid === user.uid))) && (
                  <button
                    type="button"
                    className="btn btn-soft btn-full"
                    onClick={handleResetStuckCharades}
                  >
                    Reset Current Charades Turn
                  </button>
                )}

              {isOwner && (
                <button
                  type="button"
                  className="btn btn-soft btn-full"
                  onClick={handleResetScores}
                >
                  Reset Scores to 0
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  className="btn btn-danger-soft btn-full"
                  onClick={handleDeleteRoom}
                  disabled={deleting}
                >
                  <Trash2 size={16} />
                  {deleting ? 'Closing room...' : 'End & Delete Room'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== DRAWER: TRIP PLAYLIST & HISTORY ==================== */}
      {drawer === 'memories' && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawer('none');
          }}
        >
          <div className="sheet-panel" role="dialog" aria-label="Trip playlist and history">
            <div className="sheet-head">
              <h3>Trip Playlist &amp; History</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawer('none')}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {memories.length === 0 ? (
              <p className="game-card-desc">
                Songs sung and movies guessed during this trip will appear here as your shared family memory board.
              </p>
            ) : (
              <div className="list-stack">
                {memories.map((m) => (
                  <div key={m.id || `${m.createdAt}-${m.title}`} className="memory-item">
                    <div>
                      <div className="memory-title">
                        {m.gameType === 'antakshari' ? '♪ ' : '🎬 '}
                        {m.title}
                      </div>
                      <div className="memory-sub">
                        {m.teamName} · {m.detail}
                      </div>
                    </div>
                    {m.points > 0 && (
                      <span className="meta-chip" style={{ color: '#1F7A6E' }}>
                        +{m.points}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== DRAWER: PEOPLE & CARS ==================== */}
      {drawer === 'people' && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawer('none');
          }}
        >
          <div className="sheet-panel" role="dialog" aria-label="Players and cars in room">
            <div className="sheet-head">
              <h3>Family Tuned In ({membersList.length})</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDrawer('none')}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="list-stack">
              {membersList.map((member) => {
                const team = room.teams.find((t) => t.id === member.teamId);
                return (
                  <div key={member.uid} className="member-item">
                    <div>
                      <div className="memory-title">
                        {member.name}
                        {member.uid === room.ownerId ? ' (Host)' : ''}
                      </div>
                      <div className="memory-sub">{member.carLabel}</div>
                    </div>
                    {team && (
                      <span className="meta-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="team-dot" style={{ backgroundColor: team.color, width: 9, height: 9 }} />
                        {team.name}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={handleCopyInvite}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Invite Link Copied!' : 'Copy Invite Link for Another Car'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
