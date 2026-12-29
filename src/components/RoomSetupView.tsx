import React, { useState } from 'react';
import { ArrowLeft, Play, Plus, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CharadesPack, GameType, TeamMode } from '../types/game';
import { ROOM_NAME_IDEAS, TEAM_PALETTE } from '../types/game';
import { PACK_LABELS } from '../data/charadesData';

interface RoomSetupViewProps {
  gameType: GameType;
  user: User | null;
  busy: boolean;
  onBack: () => void;
  onStart: (config: {
    roomName: string;
    carLabel: string;
    gameType: GameType;
    teamMode: TeamMode;
    teamNames: string[];
    timerSeconds: number;
    selectedPacks: CharadesPack[];
  }) => Promise<void>;
}

const TIMER_OPTIONS = [
  { label: 'No Timer', value: 0 },
  { label: '30s', value: 30 },
  { label: '45s', value: 45 },
  { label: '60s', value: 60 },
  { label: '90s', value: 90 },
];

export const RoomSetupView: React.FC<RoomSetupViewProps> = ({
  gameType,
  user,
  busy,
  onBack,
  onStart,
}) => {
  const [roomName, setRoomName] = useState(
    () => ROOM_NAME_IDEAS[Math.floor(Math.random() * ROOM_NAME_IDEAS.length)],
  );
  const [carLabel, setCarLabel] = useState('Car 1');
  const [teamMode, setTeamMode] = useState<TeamMode>('multi');
  const [teamNames, setTeamNames] = useState<string[]>(['Car 1 Singers', 'Car 2 Stars']);
  const [timerSeconds, setTimerSeconds] = useState<number>(gameType === 'charades' ? 60 : 45);
  const [selectedPacks, setSelectedPacks] = useState<CharadesPack[]>([
    'bollywood',
    'hollywood',
    'kids',
  ]);

  const togglePack = (pack: CharadesPack) => {
    setSelectedPacks((prev) => {
      if (prev.includes(pack)) {
        return prev.length > 1 ? prev.filter((p) => p !== pack) : prev;
      }
      return [...prev, pack];
    });
  };

  const handleAddTeam = () => {
    if (teamNames.length >= 6) return;
    const nextIdx = teamNames.length;
    setTeamNames([...teamNames, `Team ${TEAM_PALETTE[nextIdx % TEAM_PALETTE.length].name}`]);
  };

  const handleRemoveTeam = (index: number) => {
    if (teamNames.length <= 2) return;
    setTeamNames(teamNames.filter((_, i) => i !== index));
  };

  const handleTeamRename = (index: number, value: string) => {
    setTeamNames(teamNames.map((t, i) => (i === index ? value : t)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onStart({
      roomName,
      carLabel,
      gameType,
      teamMode,
      teamNames: teamMode === 'single' ? ['Team Family'] : teamNames,
      timerSeconds,
      selectedPacks,
    });
  };

  return (
    <main className="setup-shell">
      <form className="setup-card" onSubmit={handleSubmit}>
        <div className="setup-header">
          <div>
            <p className="section-label">
              {gameType === 'antakshari' ? 'Singing Game' : 'Movie Guessing'}
            </p>
            <h1 className="setup-title">
              {gameType === 'antakshari' ? 'Antakshari' : 'Dumb Charades'}
            </h1>
          </div>
          <button type="button" className="btn btn-soft" onClick={onBack}>
            <ArrowLeft size={16} />
            Back
          </button>
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="setup-room-name">
              Holiday Room Name
            </label>
            <input
              id="setup-room-name"
              type="text"
              className="text-input"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              maxLength={60}
              placeholder="Holiday Express"
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="setup-car-label">
              Your Car or Spot
            </label>
            <input
              id="setup-car-label"
              type="text"
              className="text-input"
              value={carLabel}
              onChange={(e) => setCarLabel(e.target.value)}
              maxLength={30}
              placeholder="Car 1 / Living Room"
            />
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">How is everyone playing?</span>
          <div className="segmented" role="radiogroup" aria-label="Team mode">
            <button
              type="button"
              className={`segmented-btn ${teamMode === 'single' ? 'is-active' : ''}`}
              onClick={() => setTeamMode('single')}
            >
              1 Team (All Together)
            </button>
            <button
              type="button"
              className={`segmented-btn ${teamMode === 'multi' ? 'is-active' : ''}`}
              onClick={() => setTeamMode('multi')}
            >
              Multiple Teams
            </button>
          </div>
        </div>

        {teamMode === 'multi' && (
          <div className="field-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="field-label">Teams ({teamNames.length})</span>
              {teamNames.length < 6 && (
                <button
                  type="button"
                  onClick={handleAddTeam}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    color: '#1F7A6E',
                  }}
                >
                  <Plus size={15} /> Add team
                </button>
              )}
            </div>
            <div className="team-list-editor">
              {teamNames.map((tName, idx) => (
                <div key={idx} className="team-row-edit">
                  <span
                    className="team-dot"
                    style={{ backgroundColor: TEAM_PALETTE[idx % TEAM_PALETTE.length].color }}
                  />
                  <input
                    type="text"
                    className="text-input"
                    value={tName}
                    onChange={(e) => handleTeamRename(idx, e.target.value)}
                    maxLength={32}
                    placeholder={`Team ${idx + 1}`}
                    aria-label={`Team ${idx + 1} name`}
                  />
                  {teamNames.length > 2 && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleRemoveTeam(idx)}
                      aria-label={`Remove team ${idx + 1}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="field-group">
          <span className="field-label">Turn Timer</span>
          <div className="pill-row">
            {TIMER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`toggle-pill ${timerSeconds === opt.value ? 'is-active' : ''}`}
                onClick={() => setTimerSeconds(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {gameType === 'charades' && (
          <div className="field-group">
            <span className="field-label">Movie Packs</span>
            <div className="pill-row">
              {(Object.keys(PACK_LABELS) as CharadesPack[]).map((pack) => (
                <button
                  key={pack}
                  type="button"
                  className={`toggle-pill ${selectedPacks.includes(pack) ? 'is-active' : ''}`}
                  onClick={() => togglePack(pack)}
                >
                  {PACK_LABELS[pack].label}
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          id="launch-room-btn"
          type="submit"
          className={`btn btn-lg btn-full ${gameType === 'antakshari' ? 'btn-primary' : 'btn-teal'}`}
          disabled={busy}
        >
          <Play size={18} fill="currentColor" />
          {busy
            ? 'Opening room...'
            : user
              ? 'Start Live Game'
              : 'Sign in with Google & Start'}
        </button>
      </form>
    </main>
  );
};
