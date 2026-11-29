import { SoundEngine } from './audio';
import {
  loadArticulatedCharacterSprite,
  type ArticulatedCharacterSprite,
} from './characterSprite';
import { getWaveY, renderGameFrame } from './renderer';
import {
  DIALOGUE_TEXT,
  toBengaliDigits,
  type Cloud,
  type Collectible,
  type DialogueKey,
  type FloatingScorePopup,
  type GameHudSnapshot,
  type GameState,
  type Obstacle,
  type Particle,
  type Player,
  type Seagull,
  type SpeechBubble,
} from './types';

const HIGH_SCORE_STORAGE_KEY = 'dube_gelam_vaschi_highscore_v1';
const DAILY_HIGH_SCORE_STORAGE_KEY = 'dube_gelam_vaschi_daily_highscore_v1';
const WATERLINE_RATIO = 0.72;
const MAX_PARTICLES = 220;

function getLocalCalendarDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public readonly sound: SoundEngine;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;

  private width = 1280;
  private height = 720;
  private dpr = 1;

  private gameState: GameState = 'TITLE_MENU';
  private score = 0;
  private survivalAccumulator = 0;
  private nextMilestone = 100;
  private highScore = 0;
  private dailyHighScore = 0;
  private dailyHighScoreDate = getLocalCalendarDayKey();
  private isNewRecord = false;
  private gameOverReason = '';

  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private gameOverAtMs = 0;

  private obstacleTimer = 1.4;
  private collectibleTimer = 2.2;
  private nextEntityId = 1;

  private player: Player;
  private obstacles: Obstacle[] = [];
  private collectibles: Collectible[] = [];
  private particles: Particle[] = [];
  private popups: FloatingScorePopup[] = [];
  private clouds: Cloud[] = [];
  private seagulls: Seagull[] = [];
  private bubble: SpeechBubble | null = null;
  private titleBubbleCooldown = 2.0;

  private heldSwim = false;
  private lastHudEmit = 0;
  private obstaclesCleared = 0;
  private characterSprite: ArticulatedCharacterSprite | null = null;
  private mouthBubbleAccum = 0;
  private bodyBubbleAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    onHudUpdate: (snapshot: GameHudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;

    this.highScore = this.loadHighScore();
    const daily = this.loadDailyHighScore();
    this.dailyHighScoreDate = daily.date;
    this.dailyHighScore = daily.score;
    this.player = this.createInitialPlayer();
    this.initParticlePool();
    this.resize();
    this.initScenery();
    this.emitHud(true);

    loadArticulatedCharacterSprite((sprite) => {
      this.characterSprite = sprite;
    });
  }

  private loadHighScore(): number {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(val: number): void {
    try {
      localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(val));
    } catch {
      // Ignore storage errors in private frames
    }
  }

  private loadDailyHighScore(): { date: string; score: number } {
    const today = getLocalCalendarDayKey();
    try {
      const raw = localStorage.getItem(DAILY_HIGH_SCORE_STORAGE_KEY);
      if (!raw) return { date: today, score: 0 };
      const parsed = JSON.parse(raw) as { date?: unknown; score?: unknown };
      if (
        parsed &&
        parsed.date === today &&
        typeof parsed.score === 'number' &&
        Number.isFinite(parsed.score) &&
        parsed.score > 0
      ) {
        return { date: today, score: Math.floor(parsed.score) };
      }
      return { date: today, score: 0 };
    } catch {
      return { date: today, score: 0 };
    }
  }

  private saveDailyHighScore(date: string, val: number): void {
    try {
      localStorage.setItem(
        DAILY_HIGH_SCORE_STORAGE_KEY,
        JSON.stringify({ date, score: val })
      );
    } catch {
      // Ignore storage errors in private frames
    }
  }

  private syncDailyHighScoreRollover(): void {
    const today = getLocalCalendarDayKey();
    if (today !== this.dailyHighScoreDate) {
      this.dailyHighScoreDate = today;
      this.dailyHighScore = 0;
      this.saveDailyHighScore(today, 0);
    }
  }

  private getWaterBaseY(): number {
    return this.height * WATERLINE_RATIO;
  }

  private createInitialPlayer(): Player {
    const waterBaseY = this.getWaterBaseY();
    return {
      x: Math.max(96, Math.min(260, this.width * 0.22)),
      y: waterBaseY - 14,
      vy: 0,
      radius: 30,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      submergedRatio: 0.2,
      wasSubmerged: false,
      breath: 100,
      hearts: 3,
      maxHearts: 3,
      invulnTimer: 0,
      hitFlashTimer: 0,
      armSplashTimer: 0,
      coolTimer: 0,
      mood: 'happy',
    };
  }

  private initParticlePool(): void {
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      kind: 'droplet',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      alpha: 1,
      life: 0,
      maxLife: 1,
      color: '#FFFFFF',
      phase: 0,
      wobbleAmp: 0,
      wobbleFreq: 6,
    }));
  }

  private initScenery(): void {
    this.clouds = [
      { x: this.width * 0.12, y: this.height * 0.15, scale: 1.05, speed: 16, layer: 1 },
      { x: this.width * 0.42, y: this.height * 0.10, scale: 0.8, speed: 11, layer: 0 },
      { x: this.width * 0.7, y: this.height * 0.27, scale: 1.2, speed: 19, layer: 1 },
      { x: this.width * 0.92, y: this.height * 0.19, scale: 0.72, speed: 12, layer: 0 },
    ];
    this.seagulls = [
      { x: this.width * 0.35, y: this.height * 0.23, speed: 34, wingPhase: 0.4, scale: 0.9 },
      { x: this.width * 0.39, y: this.height * 0.28, speed: 31, wingPhase: 1.9, scale: 0.72 },
    ];
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, w);
    this.height = Math.max(420, h);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.player.x = Math.max(84, Math.min(270, this.width * 0.22));
    if (this.gameState === 'TITLE_MENU') {
      this.player.y = this.getWaterBaseY() - 14;
    }
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.sound.stopActiveVoice();
  }

  public getGameState(): GameState {
    return this.gameState;
  }

  public getTimeSinceGameOver(): number {
    return performance.now() - this.gameOverAtMs;
  }

  public startGame(): void {
    this.sound.unlock('floating');
    this.syncDailyHighScoreRollover();
    this.score = 0;
    this.obstaclesCleared = 0;
    this.survivalAccumulator = 0;
    this.nextMilestone = 100;
    this.isNewRecord = false;
    this.gameOverReason = '';
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.obstacles = [];
    this.collectibles = [];
    this.popups = [];
    this.mouthBubbleAccum = 0;
    this.bodyBubbleAccum = 0;
    this.initParticlePool();
    this.player = this.createInitialPlayer();
    this.obstacleTimer = 1.3;
    this.collectibleTimer = 1.8;
    this.gameState = 'PLAYING';
    this.triggerDialogue('floating', true);
    this.swimImpulse();
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.gameState === 'PLAYING') {
      this.gameState = 'PAUSED';
      this.heldSwim = false;
      this.sound.stopActiveVoice();
      this.emitHud(true);
    } else if (this.gameState === 'PAUSED') {
      this.gameState = 'PLAYING';
      this.lastTimestamp = performance.now();
      this.emitHud(true);
    }
  }

  public returnToMenu(): void {
    this.syncDailyHighScoreRollover();
    this.gameState = 'TITLE_MENU';
    this.heldSwim = false;
    this.obstacles = [];
    this.collectibles = [];
    this.popups = [];
    this.bubble = null;
    this.player = this.createInitialPlayer();
    this.sound.stopActiveVoice();
    this.emitHud(true);
  }

  public setSwimHeld(held: boolean): void {
    this.heldSwim = held;
  }

  public clearInputs(): void {
    this.heldSwim = false;
  }

  public handleSwimAction(): void {
    if (this.gameState !== 'PLAYING') return;
    this.sound.unlock();
    this.swimImpulse();
  }

  private swimImpulse(): void {
    const p = this.player;
    const waterBaseY = this.getWaterBaseY();
    const waveAmp = this.getWaveAmplitude();
    const surfaceY = getWaveY(p.x, waterBaseY, this.elapsedTime, waveAmp);

    // Responsive buoyant swim kick
    p.vy = Math.max(-440, Math.min(p.vy, 120) - 340);
    if (p.vy > -275) {
      p.vy = -295;
    }

    p.scaleX = 0.84;
    p.scaleY = 1.18;
    p.armSplashTimer = 0.28;

    // If player was sinking/submerged and kicks back upward near or above water, trigger viral dialogue!
    if (p.wasSubmerged || p.y > surfaceY - 14) {
      this.triggerDialogue('floating', false);
      if (p.coolTimer <= 0) {
        p.mood = 'happy';
      }
    }

    // Spawn splash droplets or underwater bubbles
    if (p.y > surfaceY + 6) {
      this.spawnBurst('bubble', p.x, p.y - 10, 6, '#E0F2FE');
    } else {
      this.spawnBurst('droplet', p.x, surfaceY, 9, '#E0F2FE');
    }
  }

  private triggerDialogue(key: DialogueKey, playAudioNow: boolean, silent = false): void {
    this.bubble = {
      key,
      text: DIALOGUE_TEXT[key],
      timer: key === 'bonus' ? 1.8 : 1.55,
      maxTimer: key === 'bonus' ? 1.8 : 1.55,
      popScale: 1.22,
    };
    if (!silent) {
      this.sound.playDialogue(key, playAudioNow);
    }
  }

  private getWaveAmplitude(): number {
    const difficulty = Math.min(1, this.score / 450);
    return 9 + difficulty * 6;
  }

  private getScrollSpeed(): number {
    const difficulty = Math.min(1, this.score / 500);
    return 205 + difficulty * 145;
  }

  private update(dt: number): void {
    if (this.gameState === 'PAUSED') return;

    this.elapsedTime += dt;

    // Clouds & Seagulls drift continuously across expanded sky
    for (const cloud of this.clouds) {
      cloud.x -= cloud.speed * dt;
      if (cloud.x < -140) {
        cloud.x = this.width + 130;
        cloud.y = this.height * (0.08 + Math.random() * 0.28);
      }
    }
    for (const gull of this.seagulls) {
      gull.x -= gull.speed * dt;
      gull.wingPhase += dt * 7;
      if (gull.x < -40) {
        gull.x = this.width + 60 + Math.random() * 120;
        gull.y = this.height * (0.14 + Math.random() * 0.22);
      }
    }

    // Title Screen live ocean diorama
    if (this.gameState === 'TITLE_MENU') {
      const waterBaseY = this.getWaterBaseY();
      const surfaceY = getWaveY(this.player.x, waterBaseY, this.elapsedTime, 10);
      this.player.y = surfaceY - 10 + Math.sin(this.elapsedTime * 2.5) * 14;
      this.player.rotation = Math.sin(this.elapsedTime * 2) * 0.08;
      this.player.mood = Math.sin(this.elapsedTime * 1.1) > -0.35 ? 'happy' : 'panicked';
      this.emitUnderwaterAirBubbles(dt, surfaceY, true);
      this.updateParticles(dt);
      this.titleBubbleCooldown -= dt;
      if (this.titleBubbleCooldown <= 0) {
        this.titleBubbleCooldown = 3.2;
        const demoKey: DialogueKey = this.player.mood === 'panicked' ? 'sinking' : 'floating';
        this.triggerDialogue(demoKey, false, true);
      }
      if (this.bubble) {
        this.bubble.timer -= dt;
        this.bubble.popScale += (1 - this.bubble.popScale) * Math.min(1, dt * 14);
        if (this.bubble.timer <= 0) this.bubble = null;
      }
      return;
    }

    if (this.gameState === 'GAME_OVER') {
      // Gentle sinking drift after game over
      const waterBaseY = this.getWaterBaseY();
      const surfaceY = getWaveY(this.player.x, waterBaseY, this.elapsedTime, this.getWaveAmplitude());
      this.player.vy = Math.min(180, this.player.vy + 220 * dt);
      this.player.y = Math.min(this.height + 60, this.player.y + this.player.vy * dt);
      this.player.rotation += dt * 0.8;
      this.emitUnderwaterAirBubbles(dt, surfaceY, false);
      this.updateParticles(dt);
      this.updatePopups(dt);
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      }
      return;
    }

    // Active PLAYING simulation
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      return;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    const p = this.player;
    const waterBaseY = this.getWaterBaseY();
    const waveAmp = this.getWaveAmplitude();
    const surfaceY = getWaveY(p.x, waterBaseY, this.elapsedTime, waveAmp);

    // Player Physics (Gravity pulls down constantly; water provides gentle drag & held flutter)
    const inWater = p.y > surfaceY - 4;
    const gravity = inWater ? (this.heldSwim ? 420 : 620) : 820;
    p.vy += gravity * dt;

    if (inWater) {
      p.vy *= Math.pow(0.45, dt);
    }
    p.vy = Math.max(-470, Math.min(430, p.vy));
    p.y += p.vy * dt;

    // Gentle sky ceiling bounce (stays clear below top HUD)
    const minTopY = Math.max(66, p.radius + 24);
    if (p.y < minTopY) {
      p.y = minTopY;
      if (p.vy < 0) p.vy *= 0.2;
    }

    // Spring squash & stretch back to (1, 1)
    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);
    p.rotation = Math.max(-0.35, Math.min(0.42, p.vy * 0.0011));

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    if (p.armSplashTimer > 0) p.armSplashTimer = Math.max(0, p.armSplashTimer - dt);
    if (p.coolTimer > 0) p.coolTimer = Math.max(0, p.coolTimer - dt);

    // Calculate how submerged the face is (0 = above, 1 = deep under)
    const depthBelowSurface = p.y - surfaceY;
    p.submergedRatio = Math.max(0, Math.min(1, (depthBelowSurface + p.radius * 0.4) / (p.radius * 1.4)));
    const isNowSubmerged = depthBelowSurface > -2;

    // Viral Dialogue Trigger: Sinking close to or below waterline!
    if (isNowSubmerged && !p.wasSubmerged && p.vy > 20) {
      this.spawnBurst('droplet', p.x, surfaceY, 7, '#BAE6FD');
      this.spawnBurst('bubble', p.x, Math.max(surfaceY + 12, p.y + 8), 8, '#E0F2FE');
      this.triggerDialogue('sinking', false);
    } else if (depthBelowSurface > 36 && (!this.bubble || this.bubble.key !== 'sinking')) {
      this.triggerDialogue('sinking', false);
    } else if (!isNowSubmerged && p.wasSubmerged && p.vy < -20) {
      this.triggerDialogue('floating', false);
    }

    // Breath ("দম") mechanic & dynamic rising air bubbles whenever below water surface
    if (depthBelowSurface > 8) {
      p.breath = Math.max(0, p.breath - 15.5 * dt);
    } else {
      p.breath = Math.min(100, p.breath + 48 * dt);
    }
    this.emitUnderwaterAirBubbles(dt, surfaceY, false);

    // Mood State priority
    if (p.hitFlashTimer > 0) {
      p.mood = 'hurt';
    } else if (p.coolTimer > 0) {
      p.mood = 'cool';
    } else if (isNowSubmerged || p.breath < 42) {
      p.mood = 'panicked';
    } else {
      p.mood = 'happy';
    }

    // Spawn small splash bubbles/droplets around frantically kicking legs & paddling hands when sinking
    if ((p.mood === 'panicked' || (p.vy > 45 && depthBelowSurface > -28)) && p.coolTimer <= 0) {
      if (Math.random() < dt * 16) {
        const limbSide = Math.random() < 0.5 ? -1 : 1;
        const isLegSplash = Math.random() < 0.6;
        const sx = p.x + limbSide * (isLegSplash ? 16 : 36) + (Math.random() - 0.5) * 10;
        const sy = isLegSplash ? p.y + 68 + Math.random() * 26 : p.y + 10 + Math.random() * 14;
        if (sy > surfaceY - 8) {
          this.spawnSingleParticle(
            'bubble',
            sx,
            sy,
            limbSide * (18 + Math.random() * 25),
            -45 - Math.random() * 45,
            2.6 + Math.random() * 3.2,
            0.65,
            '#E0F2FE'
          );
        } else {
          this.spawnSingleParticle(
            'droplet',
            sx,
            surfaceY,
            limbSide * (35 + Math.random() * 40),
            -65 - Math.random() * 50,
            2.5 + Math.random() * 2.5,
            0.45,
            '#BAE6FD'
          );
        }
      }
    }

    p.wasSubmerged = isNowSubmerged;

    // Drowning checks (breath ran out OR sank to ocean floor)
    if (p.breath <= 0) {
      this.triggerGameOver('দম ফুরিয়ে তলিয়ে গেছেন!');
      return;
    }
    if (p.y > this.height - 20) {
      this.triggerGameOver('গভীর সাগরের তলায় ডুবে গেছেন!');
      return;
    }

    // Survival Score (+10 points/sec) & Milestone Trigger
    this.survivalAccumulator += dt * 10;
    if (this.survivalAccumulator >= 1) {
      const gained = Math.floor(this.survivalAccumulator);
      this.survivalAccumulator -= gained;
      this.addScore(gained);
    }

    // Spawn & Update Obstacles
    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      this.spawnObstacle(waterBaseY);
      const difficulty = Math.min(1, this.score / 500);
      this.obstacleTimer = 1.65 - difficulty * 0.65 + Math.random() * 0.65;
    }

    // Spawn & Update Collectibles
    this.collectibleTimer -= dt;
    if (this.collectibleTimer <= 0) {
      this.spawnCollectible(waterBaseY);
      this.collectibleTimer = 2.4 + Math.random() * 1.8;
    }

    const scrollSpeed = this.getScrollSpeed();

    // Update Obstacles & Collisions
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      if (obs.warningTimer > 0) {
        obs.warningTimer -= dt;
        continue;
      }

      obs.x -= (scrollSpeed * obs.vx) * dt;
      if (obs.kind === 'jellyfish') {
        const jellyBobAmp = Math.min(24, Math.max(12, (this.height - waterBaseY) * 0.12));
        obs.y = obs.baseY + Math.sin(this.elapsedTime * 2.8 + obs.phase) * jellyBobAmp;
      } else if (obs.kind === 'driftwood') {
        obs.y = getWaveY(obs.x, waterBaseY, this.elapsedTime, waveAmp) + 4;
      } else {
        obs.y = getWaveY(obs.x, waterBaseY, this.elapsedTime, waveAmp) - 8;
        if (Math.random() < dt * 18) {
          this.spawnSingleParticle('droplet', obs.x + obs.width * 0.42, obs.y + 8, 50 + Math.random() * 60, -40 - Math.random() * 50, 3 + Math.random() * 2.5, 0.45, '#FFFFFF');
        }
      }

      // Collision check
      if (!obs.hit && p.invulnTimer <= 0 && this.checkObstacleHit(p, obs)) {
        obs.hit = true;
        this.onPlayerHit(obs);
        if (this.gameState !== 'PLAYING') return;
      }

      // Track obstacles crossed; trigger "বাহ, মজা তো!" every 5 obstacles!
      if (!obs.passed && obs.x + obs.width * 0.5 < p.x - p.radius) {
        obs.passed = true;
        this.obstaclesCleared += 1;
        if (this.obstaclesCleared % 5 === 0) {
          this.player.coolTimer = 2.0;
          this.player.mood = 'cool';
          this.triggerDialogue('bonus', false);
          this.spawnBurst('sparkle', p.x, p.y - 18, 12, '#FACC15');
        }
      }

      if (obs.x < -180) {
        this.obstacles.splice(i, 1);
      }
    }

    // Update Collectibles & Pickups
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const item = this.collectibles[i];
      item.x -= scrollSpeed * item.vx * dt;
      if (item.kind === 'lifering') {
        item.y = getWaveY(item.x, waterBaseY, this.elapsedTime, waveAmp) - 4;
      } else {
        item.y = item.baseY + Math.sin(this.elapsedTime * 3.2 + item.phase) * 14;
      }

      const dx = p.x - item.x;
      const dy = p.y - item.y;
      const hitDist = p.radius + item.radius + 4;
      if (!item.collected && dx * dx + dy * dy <= hitDist * hitDist) {
        item.collected = true;
        this.onCollectItem(item);
      }

      if (item.collected || item.x < -100) {
        this.collectibles.splice(i, 1);
      }
    }

    // Update Speech Bubble
    if (this.bubble) {
      this.bubble.timer -= dt;
      this.bubble.popScale += (1 - this.bubble.popScale) * Math.min(1, dt * 15);
      if (this.bubble.timer <= 0) {
        this.bubble = null;
      }
    }

    this.updateParticles(dt);
    this.updatePopups(dt);

    // Throttled HUD update (~15fps for breath bar & score smoothness without overloading React)
    if (this.elapsedTime - this.lastHudEmit > 0.065) {
      this.emitHud(false);
    }
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
      this.saveHighScore(this.highScore);
    }
    this.syncDailyHighScoreRollover();
    if (this.score > this.dailyHighScore) {
      this.dailyHighScore = this.score;
      this.saveDailyHighScore(this.dailyHighScoreDate, this.dailyHighScore);
    }
    if (this.score >= this.nextMilestone) {
      this.nextMilestone += 100;
      this.player.coolTimer = 2.0;
      this.player.mood = 'cool';
      this.triggerDialogue('bonus', false);
      this.spawnBurst('sparkle', this.player.x, this.player.y - 20, 12, '#FACC15');
    }
  }

  private spawnObstacle(waterBaseY: number): void {
    const difficulty = Math.min(1, this.score / 450);
    const roll = Math.random();

    if (roll < 0.28 + difficulty * 0.14) {
      // Speedboat with 1.4s telegraph warning!
      this.obstacles.push({
        id: this.nextEntityId++,
        kind: 'speedboat',
        x: this.width + 110,
        y: waterBaseY - 8,
        baseY: waterBaseY - 8,
        width: 112,
        height: 36,
        vx: 2.15 + difficulty * 0.45,
        phase: Math.random() * Math.PI * 2,
        warningTimer: 1.35,
        hit: false,
        passed: false,
      });
    } else if (roll < 0.65) {
      // Underwater Jellyfish scaled smoothly inside the bottom water layer
      const waterDepth = Math.max(100, this.height - waterBaseY);
      const minY = waterBaseY + Math.min(42, waterDepth * 0.24);
      const maxY = Math.max(minY + 18, this.height - Math.min(54, waterDepth * 0.26));
      const baseY = minY + Math.random() * (maxY - minY);
      this.obstacles.push({
        id: this.nextEntityId++,
        kind: 'jellyfish',
        x: this.width + 60,
        y: baseY,
        baseY,
        width: 44,
        height: 54,
        vx: 1.05 + Math.random() * 0.25,
        phase: Math.random() * Math.PI * 2,
        warningTimer: 0,
        hit: false,
        passed: false,
      });
    } else {
      // Surface Driftwood
      this.obstacles.push({
        id: this.nextEntityId++,
        kind: 'driftwood',
        x: this.width + 80,
        y: waterBaseY + 4,
        baseY: waterBaseY + 4,
        width: 74,
        height: 24,
        vx: 0.95,
        phase: Math.random() * Math.PI * 2,
        warningTimer: 0,
        hit: false,
        passed: false,
      });
    }
  }

  private spawnCollectible(waterBaseY: number): void {
    const isLifeRing = Math.random() < 0.42;
    if (isLifeRing) {
      this.collectibles.push({
        id: this.nextEntityId++,
        kind: 'lifering',
        x: this.width + 50,
        y: waterBaseY - 4,
        baseY: waterBaseY - 4,
        radius: 22,
        vx: 0.96,
        phase: Math.random() * Math.PI * 2,
        collected: false,
      });
    } else {
      // Green Coconut (ডাব) floats across the tall sky-jump zone or shallow water
      const waterDepth = Math.max(100, this.height - waterBaseY);
      const minY = Math.max(105, waterBaseY - Math.min(250, this.height * 0.34));
      const maxY = Math.min(this.height - 52, waterBaseY + waterDepth * 0.45);
      const baseY = minY + Math.random() * Math.max(30, maxY - minY);
      this.collectibles.push({
        id: this.nextEntityId++,
        kind: 'coconut',
        x: this.width + 50,
        y: baseY,
        baseY,
        radius: 19,
        vx: 1.0,
        phase: Math.random() * Math.PI * 2,
        collected: false,
      });
    }
  }

  private checkObstacleHit(p: Player, obs: Obstacle): boolean {
    const pr = p.radius * 0.78;
    const halfW = obs.width * 0.4;
    const halfH = obs.height * 0.4;
    const closestX = Math.max(obs.x - halfW, Math.min(p.x, obs.x + halfW));
    const closestY = Math.max(obs.y - halfH, Math.min(p.y, obs.y + halfH));
    const dx = p.x - closestX;
    const dy = p.y - closestY;
    return dx * dx + dy * dy <= pr * pr;
  }

  private onPlayerHit(obs: Obstacle): void {
    const p = this.player;
    p.hearts = Math.max(0, p.hearts - 1);
    p.invulnTimer = 1.35;
    p.hitFlashTimer = 0.22;
    p.vy = Math.max(p.vy, 230); // Knocked downward into the water!
    p.scaleX = 1.24;
    p.scaleY = 0.78;

    this.hitstopTimer = 0.055;
    this.shakeTimer = 0.28;
    this.shakeIntensity = 11;

    this.spawnSingleParticle('ring', p.x, p.y, 0, 0, 22, 0.4, '#EF4444');
    this.spawnBurst('droplet', p.x, p.y, 12, '#FCA5A5');

    if (p.hearts <= 0) {
      const reasonMap: Record<Obstacle['kind'], string> = {
        jellyfish: 'জেলিফিশের বিষাক্ত কামড়ে কুপোকাত!',
        driftwood: 'কাঠের গুঁড়িতে ধাক্কা খেয়ে ডুবে গেছেন!',
        speedboat: 'স্পিডবোটের ধাক্কায় তলিয়ে গেছেন!',
      };
      this.triggerGameOver(reasonMap[obs.kind]);
    } else {
      this.triggerDialogue('sinking', true);
      this.emitHud(true);
    }
  }

  private onCollectItem(item: Collectible): void {
    const p = this.player;
    const bonus = item.kind === 'lifering' ? 50 : 25;
    this.addScore(bonus);

    if (item.kind === 'lifering') {
      p.breath = Math.min(100, p.breath + 40);
      if (p.hearts < p.maxHearts) {
        p.hearts += 1;
      }
    } else {
      p.breath = Math.min(100, p.breath + 15);
    }

    p.coolTimer = 2.0;
    p.mood = 'cool';

    this.triggerDialogue('bonus', false);
    this.spawnBurst('sparkle', item.x, item.y, 14, item.kind === 'lifering' ? '#FB923C' : '#A3E635');
    this.popups.push({
      x: item.x,
      y: item.y - 12,
      text: `+${toBengaliDigits(bonus)}`,
      color: item.kind === 'lifering' ? '#FDBA74' : '#BEF264',
      life: 0.9,
      maxLife: 0.9,
    });
    this.emitHud(true);
  }

  private triggerGameOver(reason: string): void {
    this.gameState = 'GAME_OVER';
    this.heldSwim = false;
    this.gameOverReason = reason;
    this.gameOverAtMs = performance.now();
    this.shakeTimer = 0.35;
    this.shakeIntensity = 14;
    this.triggerDialogue('sinking', true);
    this.emitHud(true);
  }

  private emitUnderwaterAirBubbles(
    dt: number,
    surfaceY: number,
    gentle: boolean
  ): void {
    const p = this.player;
    const depthBelowSurface = p.y - surfaceY;

    // 1. Mouth & face air bubble stream whenever the head/face dips below the water surface
    const mouthY = p.y - 14;
    if (mouthY > surfaceY + 4) {
      const depthFactor = Math.min(1.8, 0.7 + (mouthY - surfaceY) / 70);
      const rate = (gentle ? 5.5 : p.mood === 'panicked' ? 14 : 9.5) * depthFactor;
      this.mouthBubbleAccum += dt * rate;

      while (this.mouthBubbleAccum >= 1) {
        this.mouthBubbleAccum -= 1;
        const bx = p.x + (Math.random() - 0.5) * 16;
        const by = Math.max(surfaceY + 6, mouthY + (Math.random() - 0.3) * 10);
        const size = 2.0 + Math.random() * 3.4;
        this.spawnSingleParticle(
          'bubble',
          bx,
          by,
          (Math.random() - 0.5) * 16 - 10,
          -55 - Math.random() * 55,
          size,
          1.4 + Math.random() * 0.9,
          '#E0F2FE'
        );
      }
    } else {
      this.mouthBubbleAccum = 0;
    }

    // 2. Submerged torso & limb micro-bubbles whenever the character is below the water surface level
    const lowestBodyY = p.y + 92;
    if (lowestBodyY > surfaceY + 10) {
      const submergedDepth = Math.max(0, Math.min(1, (lowestBodyY - surfaceY) / 120));
      const motionBoost = Math.min(1.6, Math.abs(p.vy) / 210);
      const bodyRate =
        (gentle ? 4.5 : p.mood === 'panicked' ? 12 : 7) *
        (0.45 + submergedDepth * 0.75 + motionBoost * 0.45);
      this.bodyBubbleAccum += dt * bodyRate;

      while (this.bodyBubbleAccum >= 1) {
        this.bodyBubbleAccum -= 1;
        const minY = Math.max(surfaceY + 8, p.y - 12);
        const maxY = Math.min(this.height - 12, p.y + 88);
        if (maxY <= minY) break;

        const by = minY + Math.random() * (maxY - minY);
        const bx = p.x + (Math.random() - 0.5) * 52;
        const size = 1.6 + Math.random() * 2.8;
        this.spawnSingleParticle(
          'bubble',
          bx,
          by,
          (Math.random() - 0.5) * 20 - 14,
          -42 - Math.random() * 50,
          size,
          1.5 + Math.random() * 1.1,
          '#E0F2FE'
        );
      }
    } else if (depthBelowSurface < -60) {
      this.bodyBubbleAccum = 0;
    }
  }

  private spawnBurst(
    kind: Particle['kind'],
    x: number,
    y: number,
    count: number,
    color: string
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === 'bubble' ? 35 + Math.random() * 55 : 80 + Math.random() * 140;
      const vx = Math.cos(angle) * speed;
      const vy = kind === 'bubble' ? -45 - Math.random() * 65 : Math.sin(angle) * speed - 65;
      this.spawnSingleParticle(
        kind,
        x + (Math.random() - 0.5) * 16,
        y + (Math.random() - 0.5) * 12,
        vx,
        vy,
        kind === 'bubble' ? 2.2 + Math.random() * 3.4 : 3 + Math.random() * 4.5,
        kind === 'bubble' ? 1.1 + Math.random() * 0.8 : 0.45 + Math.random() * 0.4,
        color
      );
    }
  }

  private spawnSingleParticle(
    kind: Particle['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string
  ): void {
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.kind = kind;
        pt.x = x;
        pt.y = y;
        pt.vx = vx;
        pt.vy = vy;
        pt.size = size;
        pt.alpha = 0.95;
        pt.life = maxLife;
        pt.maxLife = maxLife;
        pt.color = color;
        pt.phase = Math.random() * Math.PI * 2;
        pt.wobbleAmp = 14 + Math.random() * 18;
        pt.wobbleFreq = 5 + Math.random() * 5;
        return;
      }
    }
  }

  private updateParticles(dt: number): void {
    const waterBaseY = this.getWaterBaseY();
    const waveAmp = this.getWaveAmplitude();

    for (const pt of this.particles) {
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === 'droplet') {
        pt.vy += 420 * dt;
      } else if (pt.kind === 'bubble') {
        // Buoyant acceleration & realistic S-curve underwater drift
        pt.vy = Math.max(-165, pt.vy - 95 * dt);
        pt.vx *= Math.pow(0.25, dt);
        pt.x += Math.sin(this.elapsedTime * pt.wobbleFreq + pt.phase) * pt.wobbleAmp * dt;
        pt.size = Math.min(7.5, pt.size + 0.4 * dt);

        // Pop cleanly when reaching the water surface wave crest
        const surfaceY = getWaveY(pt.x, waterBaseY, this.elapsedTime, waveAmp);
        if (pt.y <= surfaceY + 2) {
          pt.active = false;
          if (pt.size > 3.6 && Math.random() < 0.45) {
            this.spawnSingleParticle(
              'droplet',
              pt.x,
              surfaceY,
              (Math.random() - 0.5) * 28,
              -30 - Math.random() * 25,
              1.6,
              0.24,
              '#E0F2FE'
            );
          }
        }
      }
    }
  }

  private updatePopups(dt: number): void {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].life -= dt;
      if (this.popups[i].life <= 0) {
        this.popups.splice(i, 1);
      }
    }
  }

  private emitHud(force: boolean): void {
    if (force) {
      this.lastHudEmit = this.elapsedTime;
    } else {
      this.lastHudEmit = this.elapsedTime;
    }
    this.onHudUpdate({
      gameState: this.gameState,
      score: this.score,
      highScore: this.highScore,
      dailyHighScore: this.dailyHighScore,
      isNewRecord: this.isNewRecord,
      hearts: this.player.hearts,
      maxHearts: this.player.maxHearts,
      breath: Math.round(this.player.breath),
      gameOverReason: this.gameOverReason,
      submergedWarning: this.player.breath < 38,
    });
  }

  private render(): void {
    const shakeAmt = this.shakeTimer > 0 ? this.shakeIntensity * (this.shakeTimer / 0.35) : 0;
    const shakeX = shakeAmt > 0 ? (Math.random() * 2 - 1) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? (Math.random() * 2 - 1) * shakeAmt : 0;
    const waterBaseY = this.getWaterBaseY();
    const waveAmp = this.getWaveAmplitude();
    const surfaceY = getWaveY(this.player.x, waterBaseY, this.elapsedTime, waveAmp);
    const depthBelowSurface = this.player.y - surfaceY;
    const nearSurface = Math.abs(depthBelowSurface) < 34;
    const isSinkingState =
      this.gameState !== 'TITLE_MENU' &&
      this.player.coolTimer <= 0 &&
      (this.player.mood === 'panicked' ||
        this.player.mood === 'hurt' ||
        (this.player.vy > 45 && depthBelowSurface > -30));

    renderGameFrame({
      ctx: this.ctx,
      width: this.width,
      height: this.height,
      time: this.elapsedTime,
      waterBaseY,
      waveAmplitude: waveAmp,
      shakeX,
      shakeY,
      clouds: this.clouds,
      seagulls: this.seagulls,
      player: this.player,
      obstacles: this.obstacles,
      collectibles: this.collectibles,
      particles: this.particles,
      popups: this.popups,
      bubble: this.bubble,
      isTitleScreen: this.gameState === 'TITLE_MENU',
      characterSprite: this.characterSprite,
      nearSurface,
      isSinkingState,
    });
  }
}
