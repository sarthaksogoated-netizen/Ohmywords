
export enum GameMode {
  AI = 'AI',
  LOCAL = 'LOCAL',
  ONLINE = 'ONLINE'
}

export enum Difficulty {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD'
}

export interface Player {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  lifeLines: {
    hint: number;
    options: number;
  };
}

export interface WordResult {
  word: string;
  rarity: number; // 0-100
  definition: string;
  funFact: string;
  valid: boolean;
}

export interface RoundRecord {
  round: number;
  p1Word: string;
  p2Word: string;
  winnerId?: string;
  damage: number;
}

export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
}

export interface GameState {
  status: 'LOBBY' | 'SETUP' | 'PLAYING' | 'REVEALING' | 'FINISHED';
  mode: GameMode;
  difficulty: Difficulty;
  players: Player[];
  currentPlayerIndex: number;
  round: number;
  turnWords: Record<string, string>; // playerId -> submittedWord
  usedWords: string[]; // Global set of words used in this session
  history: RoundRecord[];
  lastResult?: {
    player1: WordResult;
    player2: WordResult;
    winnerId?: string;
    damage: number;
  };
}
