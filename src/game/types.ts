export type ArtistFilterMode =
  | 'all'
  | 'trending'
  | 'feats'
  | 'new_wave'
  | 'classics'
  | 'manual';

export type AnswerMode = 'free' | 'qcm';

export type DifficultyLevel = 'easy' | 'normal' | 'hard' | 'legend';

export type TrackCountOption = 5 | 10 | 15;
export type TimerOption = 15 | 20 | 30 | 40;

export type ScreenView =
  | 'home'
  | 'config'
  | 'loading'
  | 'playing'
  | 'results'
  | 'salon_host'
  | 'salon_join';

export interface QuizPartConfig {
  id: string;
  numberLabel: string;
  title: string;
  subtitle: string;
  description: string;
  locked: boolean;
  heroImage?: string;
  catalogCountLabel?: string;
}

export interface ArtistCatalogEntry {
  id: string;
  name: string;
  group: 'A' | 'B';
  itunesId?: number;
  category: 'new_wave' | 'classics';
}

export interface RawItunesItem {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  artistId?: number;
  artistName?: string;
  trackName?: string;
  collectionName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  releaseDate?: string;
  trackNumber?: number;
  trackCount?: number;
}

export interface NormalizedTrack {
  trackId: number;
  sourceArtistName: string;
  rawArtistName: string;
  rawTrackName: string;
  mainArtist: string;
  featuredArtists: string[];
  cleanTitle: string;
  albumName: string;
  previewUrl: string;
  artworkUrl: string;
  releaseYear?: string;
  trackNumber?: number;
  popularityScore?: number;
  popularityRank?: number;
  popularityPercentile?: number;
}

export type PlayMode = 'solo' | 'duel' | 'salon';
export type PlayerId = 'p1' | 'p2';

export interface GameConfig {
  playMode: PlayMode;
  player1Name: string;
  player2Name: string;
  filterMode: ArtistFilterMode;
  selectedArtists: string[];
  answerMode: AnswerMode;
  difficulty: DifficultyLevel;
  trackCount: TrackCountOption;
  timerSeconds: TimerOption;
}

export interface RoundScoreBreakdown {
  mainArtistPoints: number;
  featuredPoints: number;
  titlePoints: number;
  comboBonus: number;
  speedBonus: number;
  multiplier?: number;
  total: number;
  isFullCombo: boolean;
}

export interface RoundOutcome {
  track: NormalizedTrack;
  foundMainArtist: boolean;
  foundFeaturedArtists: string[];
  foundTitle: boolean;
  timeRemaining: number;
  totalTime: number;
  skipped: boolean;
  breakdown: RoundScoreBreakdown;
}

export interface DuelPlayerRoundResult {
  foundMainArtist: boolean;
  foundFeaturedArtists: string[];
  foundTitle: boolean;
  timeRemaining: number;
  breakdown: RoundScoreBreakdown;
}

export interface DuelRoundOutcome {
  track: NormalizedTrack;
  totalTime: number;
  skipped: boolean;
  p1: DuelPlayerRoundResult;
  p2: DuelPlayerRoundResult;
  roundWinner: PlayerId | 'draw';
}

export interface PartStats {
  bestScore: number;
  gamesPlayed: number;
}

export type RankTitle =
  | 'Auditeur'
  | 'Connaisseur'
  | "Disque d'Or"
  | 'Disque de Platine'
  | 'Disque de Diamant';

export interface RankInfo {
  title: RankTitle;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
  tagline: string;
  percentage: number;
}

export type QcmStep = 'artist' | 'feat' | 'title';

export interface QcmRoundQuestions {
  artistChoices: string[];
  featChoices: string[];
  featAnswerLabel: string;
  titleChoices: string[];
}
