export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type DialogueKey = 'sinking' | 'floating' | 'bonus';

export const DIALOGUE_TEXT: Record<DialogueKey, string> = {
  sinking: 'এই ডুবে গেলাম!',
  floating: 'ভাসছি, ভাসছি!',
  bonus: 'বাহ, মজা তো!',
};

export const VOICE_CLIP_PATHS: Record<DialogueKey, string> = {
  sinking: '/assets/aistudio/__________________________4a4dc67b.wav',
  floating: '/assets/aistudio/_____________e59555d3.wav',
  bonus: '/assets/aistudio/____________76603d95.wav',
};

export type ObstacleKind = 'jellyfish' | 'driftwood' | 'speedboat';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  baseY: number;
  width: number;
  height: number;
  vx: number;
  phase: number;
  warningTimer: number;
  hit: boolean;
  passed: boolean;
}

export type CollectibleKind = 'lifering' | 'coconut';

export interface Collectible {
  id: number;
  kind: CollectibleKind;
  x: number;
  y: number;
  baseY: number;
  radius: number;
  vx: number;
  phase: number;
  collected: boolean;
}

export type ParticleKind = 'droplet' | 'bubble' | 'sparkle' | 'ring';

export interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  phase: number;
  wobbleAmp: number;
  wobbleFreq: number;
}

export interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
  layer: number;
}

export interface Seagull {
  x: number;
  y: number;
  speed: number;
  wingPhase: number;
  scale: number;
}

export interface SpeechBubble {
  key: DialogueKey;
  text: string;
  timer: number;
  maxTimer: number;
  popScale: number;
}

export interface FloatingScorePopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type MoodState = 'happy' | 'panicked' | 'cool' | 'hurt';

export interface Player {
  x: number;
  y: number;
  vy: number;
  radius: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  submergedRatio: number;
  wasSubmerged: boolean;
  breath: number;
  hearts: number;
  maxHearts: number;
  invulnTimer: number;
  hitFlashTimer: number;
  armSplashTimer: number;
  coolTimer: number;
  mood: MoodState;
}

export interface GameHudSnapshot {
  gameState: GameState;
  score: number;
  highScore: number;
  dailyHighScore: number;
  isNewRecord: boolean;
  hearts: number;
  maxHearts: number;
  breath: number;
  gameOverReason: string;
  submergedWarning: boolean;
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function toBengaliDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}
