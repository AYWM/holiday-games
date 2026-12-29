import type { FieldValue, Timestamp } from 'firebase/firestore';

export type FirestoreTime = Timestamp | FieldValue | number;

export type GameType = 'antakshari' | 'charades';
export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type TeamMode = 'single' | 'multi';
export type CharadesPack = 'bollywood' | 'hollywood' | 'kids';
export type CharadesRoundPhase = 'waiting' | 'acting' | 'revealed';

export interface Team {
  id: string;
  name: string;
  color: string;
  score: number;
}

export interface RoomMember {
  uid: string;
  name: string;
  carLabel: string;
  teamId: string;
  joinedAt: number;
}

export interface AntakshariState {
  currentLetter: string;
  themePrompt: string;
  streak: number;
  usedSongCount: number;
  lastAction: string;
}

export interface MovieHint {
  category: string;
  wordCount: number;
  letterPattern: string;
  year: number;
}

export interface RevealedMovie {
  title: string;
  category: string;
  year: number;
  clue: string;
}

export interface CharadesState {
  selectedPacks: CharadesPack[];
  roundPhase: CharadesRoundPhase;
  actorUid: string | null;
  actorName: string | null;
  senderUid: string | null;
  movieHint: MovieHint | null;
  revealedMovie: RevealedMovie | null;
  usedMovieIds: string[];
  lastOutcome: 'guessed' | 'skipped' | 'pending' | null;
}

export interface ReactionPulse {
  id: string;
  emoji: string;
  senderUid: string;
  senderName: string;
  carLabel: string;
  sentAt: FirestoreTime;
}

export interface GameRoom {
  code: string;
  name: string;
  ownerId: string;
  ownerName: string;
  gameType: GameType;
  status: RoomStatus;
  teamMode: TeamMode;
  teams: Team[];
  memberUids: string[];
  members: Record<string, RoomMember>;
  activeTeamIndex: number;
  roundNumber: number;
  timerSeconds: number;
  timerRunSeconds: number;
  timerStartedAt: FirestoreTime | null;
  timerPausedRemaining: number | null;
  antakshari: AntakshariState;
  charades: CharadesState;
  lastReaction: ReactionPulse | null;
  createdAt: FirestoreTime;
  updatedAt: FirestoreTime;
}

export interface CharadesSecret {
  roomId: string;
  actorUid: string;
  senderUid: string;
  movieId: string;
  title: string;
  category: string;
  year: number;
  clue: string;
  updatedAt: FirestoreTime;
}

export interface GameMemory {
  id?: string;
  roomId: string;
  createdByUid: string;
  createdByName: string;
  gameType: GameType;
  teamName: string;
  teamColor: string;
  title: string;
  detail: string;
  points: number;
  roundNumber: number;
  createdAt: FirestoreTime;
}

export interface LiveSingingState {
  roomId: string;
  active: boolean;
  broadcasterUid: string;
  broadcasterName: string;
  carLabel: string;
  teamName: string;
  teamColor: string;
  isVoiceDetected: boolean;
  heardText: string;
  songTitle: string;
  artistName: string;
  albumName: string;
  artworkUrl: string;
  lyricsSource: string;
  lyricsText: string;
  currentLineIndex: number;
  updatedAt: FirestoreTime;
}

export const TEAM_PALETTE: { name: string; color: string }[] = [
  { name: 'Marigold', color: '#D96B27' },
  { name: 'Eucalyptus', color: '#1F7A6E' },
  { name: 'Indigo', color: '#3B6399' },
  { name: 'Hibiscus', color: '#C24A5B' },
  { name: 'Saffron', color: '#B8841B' },
  { name: 'Plum', color: '#7A4C79' },
];

export const ROOM_NAME_IDEAS = [
  'Highway Melodies',
  'Sunset Caravan',
  'Holiday Express',
  'Family Mehfil',
  'Palm Breeze Trip',
  'Chai & Cinema',
  'Golden Roadtrip',
  'Monsoon Jam',
];
