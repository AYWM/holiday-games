import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { pickRandomLetter } from '../data/antakshariData';
import type {
  CharadesPack,
  CharadesSecret,
  FirestoreTime,
  GameMemory,
  GameRoom,
  GameType,
  LiveSingingState,
  RoomMember,
  Team,
  TeamMode,
} from '../types/game';
import { TEAM_PALETTE } from '../types/game';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function toMillis(value: FirestoreTime | null | undefined): number {
  if (typeof value === 'number') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, '').slice(0, 6);
}

export function formatRoomCode(code: string): string {
  if (code.length === 6) {
    return `${code.slice(0, 3)} · ${code.slice(3)}`;
  }
  return code;
}

export function sanitizeName(raw: string, fallback: string, maxLen: number): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return (trimmed || fallback).slice(0, maxLen);
}

export function getDisplayFirstName(user: User): string {
  const full = user.displayName?.trim() || 'Player';
  const first = full.split(/\s+/)[0] || 'Player';
  return first.slice(0, 30);
}

export function getMembersList(room: GameRoom): RoomMember[] {
  return Object.values(room.members || {}).sort((a, b) => a.joinedAt - b.joinedAt);
}

export interface CreateRoomInput {
  user: User;
  roomName: string;
  carLabel: string;
  gameType: GameType;
  teamMode: TeamMode;
  teamNames: string[];
  timerSeconds: number;
  selectedPacks: CharadesPack[];
  startImmediately?: boolean;
}

export async function createGameRoom(input: CreateRoomInput): Promise<GameRoom> {
  const nowMs = Date.now();
  const ownerName = getDisplayFirstName(input.user);
  const cleanRoomName = sanitizeName(input.roomName, 'Family Holiday Room', 60);
  const cleanCarLabel = sanitizeName(input.carLabel, 'Car 1', 30);

  let code = generateRoomCode();
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const existing = await getDoc(doc(db, 'rooms', code));
    if (!existing.exists()) break;
    code = generateRoomCode();
  }

  const teams: Team[] =
    input.teamMode === 'single'
      ? [
          {
            id: 'team-1',
            name: sanitizeName(input.teamNames[0] || 'Team Family', 'Team Family', 32),
            color: TEAM_PALETTE[0].color,
            score: 0,
          },
        ]
      : input.teamNames.slice(0, 6).map((name, idx) => ({
          id: `team-${idx + 1}`,
          name: sanitizeName(name, `Team ${idx + 1}`, 32),
          color: TEAM_PALETTE[idx % TEAM_PALETTE.length].color,
          score: 0,
        }));

  if (teams.length === 0) {
    teams.push({
      id: 'team-1',
      name: 'Team Family',
      color: TEAM_PALETTE[0].color,
      score: 0,
    });
  }

  const hostMember: RoomMember = {
    uid: input.user.uid,
    name: ownerName,
    carLabel: cleanCarLabel,
    teamId: teams[0].id,
    joinedAt: nowMs,
  };

  const packs: CharadesPack[] =
    input.selectedPacks.length > 0 ? input.selectedPacks : ['bollywood', 'hollywood', 'kids'];

  const startLetter = pickRandomLetter();
  const isPlaying = Boolean(input.startImmediately);
  const startTimerImmediately =
    isPlaying && input.gameType === 'antakshari' && input.timerSeconds > 0;

  const roomDoc: GameRoom = {
    code,
    name: cleanRoomName,
    ownerId: input.user.uid,
    ownerName,
    gameType: input.gameType,
    status: isPlaying ? 'playing' : 'lobby',
    teamMode: input.teamMode,
    teams,
    memberUids: [input.user.uid],
    members: { [input.user.uid]: hostMember },
    activeTeamIndex: 0,
    roundNumber: 1,
    timerSeconds: input.timerSeconds,
    timerRunSeconds: startTimerImmediately ? input.timerSeconds : 0,
    timerStartedAt: startTimerImmediately ? serverTimestamp() : null,
    timerPausedRemaining: null,
    antakshari: {
      currentLetter: startLetter,
      themePrompt: '',
      streak: 0,
      usedSongCount: 0,
      lastAction: `Room opened with letter ${startLetter}`,
    },
    charades: {
      selectedPacks: packs,
      roundPhase: 'waiting',
      actorUid: null,
      actorName: null,
      senderUid: null,
      movieHint: null,
      revealedMovie: null,
      usedMovieIds: [],
      lastOutcome: null,
    },
    lastReaction: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'rooms', code), roomDoc);
    return {
      ...roomDoc,
      timerStartedAt: startTimerImmediately ? nowMs : null,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${code}`);
  }
}

export async function joinGameRoom(
  rawCode: string,
  user: User,
  carLabel: string,
  preferredTeamId?: string,
): Promise<GameRoom | null> {
  const code = normalizeRoomCode(rawCode);
  if (code.length !== 6) {
    return null;
  }
  const ref = doc(db, 'rooms', code);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
  }

  if (!snap.exists()) {
    return null;
  }

  const room = snap.data({ serverTimestamps: 'estimate' }) as GameRoom;
  if (room.status === 'finished') {
    throw new Error('This family room has ended.');
  }
  const displayName = getDisplayFirstName(user);
  const cleanCar = sanitizeName(carLabel, 'Remote Car', 30);
  const currentMemberCount = Object.keys(room.members || {}).length;
  const validTeamId =
    preferredTeamId && room.teams.some((t) => t.id === preferredTeamId)
      ? preferredTeamId
      : room.teams[currentMemberCount % room.teams.length]?.id || room.teams[0].id;

  const alreadyMember = room.memberUids.includes(user.uid);
  const nowMs = Date.now();

  if (!alreadyMember) {
    if (room.memberUids.length >= 24) {
      throw new Error('This family room is full (24 players max).');
    }
    const newMember: RoomMember = {
      uid: user.uid,
      name: displayName,
      carLabel: cleanCar,
      teamId: validTeamId,
      joinedAt: nowMs,
    };
    const nextMemberUids = [...room.memberUids, user.uid];
    const nextMembers: Record<string, RoomMember> = {
      ...(room.members || {}),
      [user.uid]: newMember,
    };
    try {
      await updateDoc(ref, {
        memberUids: nextMemberUids,
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
      return {
        ...room,
        memberUids: nextMemberUids,
        members: nextMembers,
        updatedAt: nowMs,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
    }
  } else {
    const existing = room.members?.[user.uid];
    const updatedSelf: RoomMember = {
      uid: user.uid,
      name: displayName,
      carLabel: cleanCar || existing?.carLabel || 'Remote Car',
      teamId: preferredTeamId ? validTeamId : existing?.teamId || validTeamId,
      joinedAt: existing?.joinedAt || nowMs,
    };
    const nextMembers: Record<string, RoomMember> = {
      ...(room.members || {}),
      [user.uid]: updatedSelf,
    };
    try {
      await updateDoc(ref, {
        members: nextMembers,
        updatedAt: serverTimestamp(),
      });
      return { ...room, members: nextMembers, updatedAt: nowMs };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
    }
  }
}

export async function updateGameRoom(
  code: string,
  patch: Partial<Omit<GameRoom, 'code' | 'ownerId' | 'createdAt'>>,
): Promise<void> {
  const ref = doc(db, 'rooms', code);
  try {
    await updateDoc(ref, {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function deleteGameRoom(code: string): Promise<void> {
  try {
    // Clean up child subcollections while parent room still exists for owner rules
    await deleteDoc(doc(db, 'rooms', code, 'secrets', 'current')).catch(() => {});
    await deleteDoc(doc(db, 'rooms', code, 'liveSinging', 'current')).catch(() => {});

    const memSnap = await getDocs(collection(db, 'rooms', code, 'memories'));
    await Promise.all(memSnap.docs.map((d) => deleteDoc(d.ref)));

    await deleteDoc(doc(db, 'rooms', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${code}`);
  }
}

export async function writeCharadesSecret(
  secret: Omit<CharadesSecret, 'updatedAt'>,
): Promise<void> {
  const ref = doc(db, 'rooms', secret.roomId, 'secrets', 'current');
  try {
    await setDoc(ref, {
      ...secret,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${secret.roomId}/secrets/current`);
  }
}

export async function writeLiveSinging(
  state: Omit<LiveSingingState, 'updatedAt'>,
): Promise<void> {
  const ref = doc(db, 'rooms', state.roomId, 'liveSinging', 'current');
  try {
    await setDoc(ref, {
      ...state,
      broadcasterName: state.broadcasterName.slice(0, 30),
      carLabel: state.carLabel.slice(0, 30),
      teamName: state.teamName.slice(0, 32),
      teamColor: state.teamColor.slice(0, 20),
      heardText: state.heardText.slice(0, 220),
      songTitle: state.songTitle.slice(0, 120),
      artistName: state.artistName.slice(0, 120),
      albumName: state.albumName.slice(0, 120),
      artworkUrl: state.artworkUrl.startsWith('https://') ? state.artworkUrl.slice(0, 300) : '',
      lyricsSource: state.lyricsSource.slice(0, 30),
      lyricsText: state.lyricsText.slice(0, 12000),
      currentLineIndex: Math.max(0, Math.min(300, Math.floor(state.currentLineIndex))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `rooms/${state.roomId}/liveSinging/current`);
  }
}

export async function clearLiveSinging(
  roomId: string,
  user: User,
  teamName: string,
  teamColor: string,
  carLabel = '',
): Promise<void> {
  await writeLiveSinging({
    roomId,
    active: false,
    broadcasterUid: user.uid,
    broadcasterName: getDisplayFirstName(user),
    carLabel: carLabel.slice(0, 30),
    teamName: teamName.slice(0, 32),
    teamColor: teamColor.slice(0, 20),
    isVoiceDetected: false,
    heardText: '',
    songTitle: '',
    artistName: '',
    albumName: '',
    artworkUrl: '',
    lyricsSource: '',
    lyricsText: '',
    currentLineIndex: 0,
  });
}

export async function addGameMemory(
  memory: Omit<GameMemory, 'id' | 'createdAt'>,
): Promise<void> {
  const colRef = collection(db, 'rooms', memory.roomId, 'memories');
  try {
    await addDoc(colRef, {
      ...memory,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${memory.roomId}/memories`);
  }
}

export async function sendRoomReaction(
  code: string,
  emoji: string,
  senderUid: string,
  senderName: string,
  carLabel: string,
): Promise<void> {
  await updateGameRoom(code, {
    lastReaction: {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji: emoji.slice(0, 8),
      senderUid,
      senderName: senderName.slice(0, 30),
      carLabel: carLabel.slice(0, 30),
      sentAt: serverTimestamp(),
    },
  });
}

export function subscribeToRoom(
  code: string,
  onData: (room: GameRoom | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const ref = doc(db, 'rooms', code);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as GameRoom) : null);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}

export function subscribeToMyRooms(
  uid: string,
  onData: (rooms: GameRoom[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, 'rooms'), where('memberUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data({ serverTimestamps: 'estimate' }) as GameRoom)
        .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt))
        .slice(0, 8);
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'rooms');
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}

export function subscribeToMemories(
  code: string,
  onData: (memories: GameMemory[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const colRef = collection(db, 'rooms', code, 'memories');
  return onSnapshot(
    colRef,
    (snap) => {
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data({ serverTimestamps: 'estimate' }) as Omit<GameMemory, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `rooms/${code}/memories`);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}

export function subscribeToCharadesSecret(
  code: string,
  onData: (secret: CharadesSecret | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const ref = doc(db, 'rooms', code, 'secrets', 'current');
  return onSnapshot(
    ref,
    (snap) => {
      onData(
        snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as CharadesSecret) : null,
      );
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `rooms/${code}/secrets/current`);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}

export function subscribeToLiveSinging(
  code: string,
  onData: (state: LiveSingingState | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const ref = doc(db, 'rooms', code, 'liveSinging', 'current');
  return onSnapshot(
    ref,
    (snap) => {
      onData(
        snap.exists() ? (snap.data({ serverTimestamps: 'estimate' }) as LiveSingingState) : null,
      );
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `rooms/${code}/liveSinging/current`);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}
