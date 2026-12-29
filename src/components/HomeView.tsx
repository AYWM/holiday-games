import React, { useState } from 'react';
import { ArrowRight, Car, Music, Sparkles, Clapperboard, Users } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { GameRoom, GameType } from '../types/game';
import { formatRoomCode, normalizeRoomCode } from '../lib/roomService';

interface HomeViewProps {
  user: User | null;
  myRooms: GameRoom[];
  pendingInviteCode: string | null;
  busy: boolean;
  onChooseGame: (game: GameType) => void;
  onJoinRoom: (code: string, carLabel: string) => Promise<void>;
  onOpenExistingRoom: (room: GameRoom) => void;
  onClearInvite: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  user,
  myRooms,
  pendingInviteCode,
  busy,
  onChooseGame,
  onJoinRoom,
  onOpenExistingRoom,
  onClearInvite,
}) => {
  const [joinCode, setJoinCode] = useState(pendingInviteCode || '');
  const [carLabel, setCarLabel] = useState('Car 2');

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (cleaned.length !== 6) return;
    await onJoinRoom(cleaned, carLabel);
  };

  if (pendingInviteCode) {
    return (
      <main className="setup-shell">
        <div className="setup-card">
          <div className="setup-header">
            <div>
              <p className="section-label">Family Invite</p>
              <h1 className="setup-title">Join Room {formatRoomCode(pendingInviteCode)}</h1>
            </div>
            <button type="button" className="btn btn-soft" onClick={onClearInvite}>
              Back
            </button>
          </div>
          <p className="game-card-desc">
            Your family invited you to play live together. Add your car or seat name so everyone knows who tuned in.
          </p>
          <form onSubmit={handleJoinSubmit} className="list-stack">
            <div className="field-group">
              <label className="field-label" htmlFor="invite-car-input">
                Where are you joining from?
              </label>
              <input
                id="invite-car-input"
                type="text"
                className="text-input"
                maxLength={30}
                value={carLabel}
                onChange={(e) => setCarLabel(e.target.value)}
                placeholder="e.g. Car 2, Backseat, Living Room"
              />
            </div>
            <button
              id="join-invite-submit"
              type="submit"
              className="btn btn-primary btn-lg btn-full"
              disabled={busy}
            >
              {busy ? 'Joining room...' : user ? 'Enter Live Room' : 'Sign in with Google & Join'}
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="home-main">
      <header className="hero-header">
        <h1 className="hero-title">Holiday game night, wherever the road takes you.</h1>
        <p className="hero-subtitle">
          Play together in one room or sync live across separate cars. Pick a game to begin — no clutter, just family fun.
        </p>
      </header>

      <section className="game-grid" aria-label="Choose a game">
        <button
          id="pick-antakshari-card"
          type="button"
          className="game-card"
          onClick={() => onChooseGame('antakshari')}
        >
          <div className="game-card-art-wrap">
            <img
              src="/images/antakshari.jpg"
              alt="Family singing songs together on a sunny coastal holiday road trip"
              className="game-card-art"
            />
          </div>
          <div className="game-card-body">
            <div className="game-card-head">
              <h2 className="game-card-title">Antakshari</h2>
              <span className="game-card-tag">
                <Music size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Singing
              </span>
            </div>
            <p className="game-card-desc">
              Giant synced letters, Hindi &amp; English song hints, theme twists, and a shared playlist of every song your family sings.
            </p>
            <span className="game-card-cta">
              Start Antakshari <ArrowRight size={16} />
            </span>
          </div>
        </button>

        <button
          id="pick-charades-card"
          type="button"
          className="game-card game-card--teal"
          onClick={() => onChooseGame('charades')}
        >
          <div className="game-card-art-wrap">
            <img
              src="/images/charades.jpg"
              alt="Family laughing and acting out classic movies under a cozy spotlight"
              className="game-card-art"
            />
          </div>
          <div className="game-card-body">
            <div className="game-card-head">
              <h2 className="game-card-title">Dumb Charades</h2>
              <span className="game-card-tag">
                <Clapperboard size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Movies
              </span>
            </div>
            <p className="game-card-desc">
              Bollywood, Hollywood &amp; Kids packs with private actor-only cards so guessers in other cars only see the mystery blanks.
            </p>
            <span className="game-card-cta">
              Start Dumb Charades <ArrowRight size={16} />
            </span>
          </div>
        </button>
      </section>

      <section className="join-panel" aria-label="Join a family room">
        <div className="join-panel-copy">
          <h2>
            <Car size={18} style={{ verticalAlign: '-3px', marginRight: 8, color: '#1F7A6E' }} />
            Joining from another car?
          </h2>
          <p>Enter the 6-letter room code to sync your screen live with the rest of the family.</p>
        </div>
        <form className="join-form" onSubmit={handleJoinSubmit}>
          <input
            id="join-code-input"
            type="text"
            className="code-input"
            value={joinCode}
            onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
            placeholder="SUN7K9"
            aria-label="Room join code"
            maxLength={6}
            autoComplete="off"
          />
          <input
            id="join-car-input"
            type="text"
            className="car-input-sm"
            value={carLabel}
            onChange={(e) => setCarLabel(e.target.value)}
            placeholder="Your car (e.g. Car 2)"
            aria-label="Your car or location label"
            maxLength={30}
          />
          <button
            id="join-room-btn"
            type="submit"
            className="btn btn-teal"
            disabled={busy || normalizeRoomCode(joinCode).length !== 6}
          >
            {busy ? 'Joining...' : 'Join Room'}
          </button>
        </form>
      </section>

      {user && myRooms.length > 0 && (
        <section className="recent-section" aria-label="Your active family rooms">
          <p className="section-label">Jump Back Into a Room</p>
          <div className="recent-list">
            {myRooms.map((room) => (
              <button
                key={room.code}
                type="button"
                className="recent-room-card"
                onClick={() => onOpenExistingRoom(room)}
              >
                <div>
                  <div className="recent-room-name">{room.name}</div>
                  <div className="recent-room-meta">
                    {room.gameType === 'antakshari' ? 'Antakshari' : 'Dumb Charades'} ·{' '}
                    <Users size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                    {room.memberUids.length} {room.memberUids.length === 1 ? 'player' : 'players'}
                  </div>
                </div>
                <span className="recent-room-code">{formatRoomCode(room.code)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <footer className="subtle-footer">
        <Sparkles size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
        Made for effortless family road trips &amp; holiday evenings · More games coming soon
      </footer>
    </main>
  );
};
