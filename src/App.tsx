import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Sparkles } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getStandaloneAuthUrl,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  createGameRoom,
  joinGameRoom,
  normalizeRoomCode,
  subscribeToMemories,
  subscribeToMyRooms,
  subscribeToRoom,
} from './lib/roomService';
import type { CharadesPack, GameMemory, GameRoom, GameType, TeamMode } from './types/game';
import { HomeView } from './components/HomeView';
import { RoomSetupView } from './components/RoomSetupView';
import { RoomStage } from './components/RoomStage';

type AppScreen = 'home' | 'setup' | 'room';

function readRoomFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  if (!raw) return null;
  const cleaned = normalizeRoomCode(raw);
  return cleaned.length === 6 ? cleaned : null;
}

function updateUrlRoomParam(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState({}, '', url.toString());
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [screen, setScreen] = useState<AppScreen>('home');
  const [selectedGame, setSelectedGame] = useState<GameType>('antakshari');
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => readRoomFromUrl());

  const [myRooms, setMyRooms] = useState<GameRoom[]>([]);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<GameRoom | null>(null);
  const [memories, setMemories] = useState<GameMemory[]>([]);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showBrowserAuthLink, setShowBrowserAuthLink] = useState(false);

  // Track Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setMyRooms([]);
        setActiveRoomCode(null);
        setActiveRoom(null);
        setMemories([]);
        setScreen('home');
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to user's rooms ONLY while authenticated
  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToMyRooms(
      user.uid,
      (rooms) => setMyRooms(rooms),
      () => {
        // Non-fatal: user can still create or join by code
      },
    );
    return () => unsub();
  }, [user]);

  // Subscribe to active room & memories ONLY while authenticated
  useEffect(() => {
    if (!user || !activeRoomCode) {
      setActiveRoom(null);
      setMemories([]);
      return;
    }

    const unsubRoom = subscribeToRoom(
      activeRoomCode,
      (room) => {
        if (!room) {
          setActiveRoom(null);
          setActiveRoomCode(null);
          setScreen('home');
          updateUrlRoomParam(null);
          setErrorMsg('That holiday room was closed.');
          return;
        }
        setActiveRoom(room);
      },
      () => {
        setErrorMsg('Lost connection to the room. Please try rejoining.');
      },
    );

    const unsubMem = subscribeToMemories(
      activeRoomCode,
      (items) => setMemories(items),
      () => {},
    );

    return () => {
      unsubRoom();
      unsubMem();
    };
  }, [user, activeRoomCode]);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    setErrorMsg(null);
    setShowBrowserAuthLink(false);
    const res = await signInWithGoogle();
    if (res.user) {
      return res.user;
    }
    if (res.needsStandaloneBrowser) {
      setShowBrowserAuthLink(true);
    }
    if (res.errorMessage) {
      setErrorMsg(res.errorMessage);
    }
    return null;
  }, []);

  const handleCreateRoom = async (config: {
    roomName: string;
    carLabel: string;
    gameType: GameType;
    teamMode: TeamMode;
    teamNames: string[];
    timerSeconds: number;
    selectedPacks: CharadesPack[];
  }) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const authed = await ensureSignedIn();
      if (!authed) return;
      const room = await createGameRoom({
        ...config,
        user: authed,
        startImmediately: true,
      });
      setActiveRoom(room);
      setActiveRoomCode(room.code);
      setPendingInviteCode(null);
      updateUrlRoomParam(room.code);
      setScreen('room');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not create the room. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (code: string, carLabel: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const authed = await ensureSignedIn();
      if (!authed) return;
      const room = await joinGameRoom(code, authed, carLabel);
      if (!room) {
        setErrorMsg(`No active room found for code "${code}". Double-check the 6 letters.`);
        return;
      }
      setActiveRoom(room);
      setActiveRoomCode(room.code);
      setPendingInviteCode(null);
      updateUrlRoomParam(room.code);
      setScreen('room');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not join the room. Please check the code.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExistingRoom = (room: GameRoom) => {
    setErrorMsg(null);
    setActiveRoom(room);
    setActiveRoomCode(room.code);
    setPendingInviteCode(null);
    updateUrlRoomParam(room.code);
    setScreen('room');
  };

  const handleExitRoom = () => {
    setActiveRoomCode(null);
    setActiveRoom(null);
    setMemories([]);
    setPendingInviteCode(null);
    updateUrlRoomParam(null);
    setScreen('home');
  };

  const handleManualSignIn = async () => {
    setBusy(true);
    try {
      await ensureSignedIn();
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    updateUrlRoomParam(null);
  };

  // In live room mode, render the pure uncluttered stage without extra site header!
  if (screen === 'room' && user && activeRoom) {
    return (
      <div className="app-shell">
        {errorMsg && (
          <div style={{ maxWidth: 780, width: '100%', margin: '12px auto 0', padding: '0 16px' }}>
            <div className="alert-banner" role="alert">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} style={{ fontWeight: 800 }}>
                Dismiss
              </button>
            </div>
          </div>
        )}
        <RoomStage
          room={activeRoom}
          memories={memories}
          user={user}
          onExitRoom={handleExitRoom}
          onError={(msg) => setErrorMsg(msg)}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <nav className="topbar" aria-label="Primary navigation">
        <button
          type="button"
          className="brand-mark"
          onClick={() => {
            setScreen('home');
            setPendingInviteCode(null);
            updateUrlRoomParam(null);
          }}
        >
          <span className="brand-emblem" aria-hidden="true">
            <Sparkles size={19} />
          </span>
          <span className="brand-title">ChaloPlay</span>
        </button>

        <div className="topbar-right">
          {authReady && user ? (
            <>
              <span className="user-chip">
                <span className="user-avatar-dot">
                  {(user.displayName || 'F').charAt(0).toUpperCase()}
                </span>
                {user.displayName?.split(' ')[0] || 'Player'}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={handleSignOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <button
              id="topbar-signin-btn"
              type="button"
              className="btn btn-outline"
              style={{ height: 40, padding: '0 16px', fontSize: '0.88rem' }}
              onClick={handleManualSignIn}
              disabled={busy}
            >
              Sign in with Google
            </button>
          )}
        </div>
      </nav>

      {errorMsg && (
        <div style={{ maxWidth: 1040, width: '100%', margin: '6px auto 0', padding: '0 20px' }}>
          <div className="alert-banner" role="alert">
            <span>{errorMsg}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              {showBrowserAuthLink && (
                <a
                  href={getStandaloneAuthUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="alert-link"
                >
                  Open in Browser to Sign In
                </a>
              )}
              <button type="button" onClick={() => setErrorMsg(null)} style={{ fontWeight: 800 }}>
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {screen === 'setup' ? (
        <RoomSetupView
          gameType={selectedGame}
          user={user}
          busy={busy}
          onBack={() => setScreen('home')}
          onStart={handleCreateRoom}
        />
      ) : (
        <HomeView
          user={user}
          myRooms={myRooms}
          pendingInviteCode={pendingInviteCode}
          busy={busy}
          onChooseGame={(game) => {
            setSelectedGame(game);
            setErrorMsg(null);
            setScreen('setup');
          }}
          onJoinRoom={handleJoinRoom}
          onOpenExistingRoom={handleOpenExistingRoom}
          onClearInvite={() => {
            setPendingInviteCode(null);
            updateUrlRoomParam(null);
          }}
        />
      )}
    </div>
  );
};

export default App;
