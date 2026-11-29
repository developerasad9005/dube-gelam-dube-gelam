import { VOICE_CLIP_PATHS, type DialogueKey } from './types';

export class SoundEngine {
  private muted = false;
  private clips: Record<DialogueKey, HTMLAudioElement> | null = null;
  private activeKey: DialogueKey | null = null;
  private activeStartedAtMs = 0;
  private unlockedKeys: Record<DialogueKey, boolean> = {
    sinking: false,
    floating: false,
    bonus: false,
  };

  private lastDialogueAt: Record<DialogueKey, number> = {
    sinking: 0,
    floating: 0,
    bonus: 0,
  };
  private globalLastDialogueAt = 0;

  private ensureClips(): Record<DialogueKey, HTMLAudioElement> | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.clips) {
      const makeClip = (src: string, key: DialogueKey) => {
        const el = new Audio(src);
        el.preload = 'auto';
        el.setAttribute('playsinline', '');
        (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
        el.addEventListener('ended', () => {
          if (this.activeKey === key) {
            this.activeKey = null;
          }
        });
        el.load();
        return el;
      };

      this.clips = {
        sinking: makeClip(VOICE_CLIP_PATHS.sinking, 'sinking'),
        floating: makeClip(VOICE_CLIP_PATHS.floating, 'floating'),
        bonus: makeClip(VOICE_CLIP_PATHS.bonus, 'bonus'),
      };
    }
    return this.clips;
  }

  public unlock(skipKey?: DialogueKey): void {
    const clips = this.ensureClips();
    if (!clips) return;

    // Warm up inactive audio elements on first user gesture using muted=true
    // (iOS Safari ignores volume=0, whereas muted=true prevents audible blips)
    (Object.keys(clips) as DialogueKey[]).forEach((key) => {
      if (key === skipKey || key === this.activeKey || this.unlockedKeys[key]) {
        return;
      }
      const el = clips[key];
      el.muted = true;
      try {
        const playPromise = el.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              this.unlockedKeys[key] = true;
              if (this.activeKey !== key) {
                el.pause();
                el.currentTime = 0;
              }
              el.muted = this.muted;
            })
            .catch(() => {
              el.muted = this.muted;
            });
        } else {
          this.unlockedKeys[key] = true;
          el.pause();
          el.currentTime = 0;
          el.muted = this.muted;
        }
      } catch {
        el.muted = this.muted;
      }
    });
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopActiveVoice();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public stopActiveVoice(): void {
    if (!this.clips) return;
    (Object.keys(this.clips) as DialogueKey[]).forEach((key) => {
      const el = this.clips![key];
      el.pause();
      el.currentTime = 0;
    });
    this.activeKey = null;
  }

  public playDialogue(key: DialogueKey, force = false): void {
    if (this.muted) return;
    const clips = this.ensureClips();
    if (!clips) return;

    const nowMs = performance.now();

    if (!force) {
      if (this.activeKey) {
        const activeEl = clips[this.activeKey];
        const stillPlaying = !activeEl.paused && !activeEl.ended;
        const elapsed = nowMs - this.activeStartedAtMs;
        // Never overlap or cut off a clip too early during rapid tapping
        if (stillPlaying && (this.activeKey === key || elapsed < 550)) {
          return;
        }
      }
      if (nowMs - this.globalLastDialogueAt < 750) return;
      if (nowMs - this.lastDialogueAt[key] < 1800) return;
    }

    // Stop any currently playing voice so clips never overlap messily
    this.stopActiveVoice();

    this.lastDialogueAt[key] = nowMs;
    this.globalLastDialogueAt = nowMs;
    this.activeKey = key;
    this.activeStartedAtMs = nowMs;

    const target = clips[key];
    target.muted = false;
    target.volume = 1;
    try {
      target.currentTime = 0;
      const playPromise = target.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            this.unlockedKeys[key] = true;
          })
          .catch(() => {
            if (this.activeKey === key) {
              this.activeKey = null;
            }
          });
      } else {
        this.unlockedKeys[key] = true;
      }
    } catch {
      this.activeKey = null;
    }
  }
}
