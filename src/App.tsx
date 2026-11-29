import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, RotateCcw, Users, Volume2, VolumeX } from 'lucide-react';
import { SoundEngine } from './game/audio';
import { GameEngine } from './game/engine';
import {
  getInitialCachedPlayerCount,
  incrementGlobalPlayerCount,
} from './game/playerCounter';
import { toBengaliDigits, type GameHudSnapshot } from './game/types';

const INITIAL_HUD: GameHudSnapshot = {
  gameState: 'TITLE_MENU',
  score: 0,
  highScore: 0,
  dailyHighScore: 0,
  isNewRecord: false,
  hearts: 3,
  maxHearts: 3,
  breath: 100,
  gameOverReason: '',
  submergedWarning: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [totalPlayers, setTotalPlayers] = useState<number | null>(() =>
    getInitialCachedPlayerCount()
  );
  const didHitOnMountRef = useRef(false);
  const lastCounterHitMsRef = useRef(0);

  const recordGlobalPlayerHit = useCallback(() => {
    const now = performance.now();
    if (now - lastCounterHitMsRef.current < 1500) return;
    lastCounterHitMsRef.current = now;
    void incrementGlobalPlayerCount().then((count) => {
      setTotalPlayers(count);
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const sound = new SoundEngine();
    soundRef.current = sound;

    const engine = new GameEngine(canvas, sound, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.startLoop();

    const handleResize = () => {
      engine.resize();
    };
    window.addEventListener('resize', handleResize);

    const handleBlur = () => {
      engine.clearInputs();
    };
    window.addEventListener('blur', handleBlur);

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (isInputFocused) return;

      const state = engine.getGameState();

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (state === 'PLAYING' || state === 'PAUSED') {
          e.preventDefault();
          engine.togglePause();
        }
        return;
      }

      if (e.code === 'KeyM') {
        e.preventDefault();
        const nextMuted = !sound.isMuted();
        sound.setMuted(nextMuted);
        setMuted(nextMuted);
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') {
        if (state === 'PLAYING') {
          if (e.code === 'Enter') return;
          e.preventDefault();
          engine.setSwimHeld(true);
          if (!e.repeat) {
            engine.handleSwimAction();
          }
        } else if (state === 'TITLE_MENU' && !e.repeat) {
          if (e.code === 'Space' || e.code === 'Enter') {
            if (target && (target.tagName === 'BUTTON' || target.tagName === 'LABEL')) {
              return;
            }
            e.preventDefault();
            engine.startGame();
            recordGlobalPlayerHit();
          }
        } else if (state === 'GAME_OVER' && !e.repeat) {
          if ((e.code === 'Space' || e.code === 'Enter') && engine.getTimeSinceGameOver() > 450) {
            e.preventDefault();
            engine.startGame();
            recordGlobalPlayerHit();
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.setSwimHeld(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    if (!didHitOnMountRef.current) {
      didHitOnMountRef.current = true;
      recordGlobalPlayerHit();
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      engine.destroy();
    };
  }, [recordGlobalPlayerHit]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getGameState() === 'PLAYING') {
      e.preventDefault();
      engine.setSwimHeld(true);
      engine.handleSwimAction();
    }
  };

  const handleCanvasPointerUp = () => {
    engineRef.current?.setSwimHeld(false);
  };

  const handleStartClick = () => {
    engineRef.current?.startGame();
    recordGlobalPlayerHit();
  };

  const handleToggleMute = () => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.unlock();
    const next = !sound.isMuted();
    sound.setMuted(next);
    setMuted(next);
  };

  return (
    <main
      className="relative w-screen h-dvh overflow-hidden bg-sky-600 select-none"
      onPointerDown={handleCanvasPointerDown}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
    >
      {/* Isolated 60fps HTML5 Canvas Viewport */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full cursor-pointer touch-none"
        aria-label="ডুবে গেলাম ভাসছি গেম ক্যানভাস"
      />

      {/* Live Global Player Counter Badge (never overlaps score HUD or bottom hint) */}
      <div
        className={`pointer-events-none absolute left-3 sm:left-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-slate-950/70 px-3 py-1.5 text-xs font-semibold text-white border border-white/20 shadow-sm ${
          hud.gameState === 'TITLE_MENU' ? 'top-4' : 'bottom-3 sm:bottom-4'
        }`}
        aria-live="polite"
      >
        <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
        <span>
          মোট খেলেছেন:{' '}
          <span className="font-bold tabular-nums text-amber-200">
            {totalPlayers !== null
              ? toBengaliDigits(new Intl.NumberFormat('en-US').format(totalPlayers))
              : '...'}
          </span>{' '}
          জন
        </span>
      </div>

      {/* Top-Right Global Controls (Mute & Pause) */}
      <div
        className="absolute top-4 right-4 z-30 flex items-center gap-2"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleToggleMute}
          className="flex items-center justify-center w-11 h-11 rounded-xl bg-slate-900/80 text-white border border-white/20 hover:bg-slate-900 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
          aria-label={muted ? 'ভয়েস চালু করুন' : 'ভয়েস বন্ধ করুন'}
          title={muted ? 'ভয়েস চালু করুন (M)' : 'ভয়েস বন্ধ করুন (M)'}
        >
          {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
        </button>

        {(hud.gameState === 'PLAYING' || hud.gameState === 'PAUSED') && (
          <button
            type="button"
            onClick={() => engineRef.current?.togglePause()}
            className="flex items-center justify-center w-11 h-11 rounded-xl bg-slate-900/80 text-white border border-white/20 hover:bg-slate-900 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
            aria-label={hud.gameState === 'PAUSED' ? 'খেলা চালিয়ে যান' : 'বিরতি নিন'}
            title="বিরতি (Esc)"
          >
            {hud.gameState === 'PAUSED' ? (
              <Play className="w-5 h-5" />
            ) : (
              <Pause className="w-5 h-5" />
            )}
          </button>
        )}
      </div>

      {/* Active Gameplay Minimal HUD (pointer-events-none, no backdrop-filter over canvas) */}
      {hud.gameState === 'PLAYING' && (
        <div className="pointer-events-none absolute top-4 left-4 z-20 flex flex-col gap-2.5 max-w-[260px]">
          <div className="flex items-baseline gap-4 px-4 py-2 rounded-xl bg-slate-950/75 border border-white/20 text-white shadow-sm">
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-medium text-sky-200">স্কোর</span>
              <span className="font-display text-2xl font-extrabold tabular-nums text-amber-300">
                {toBengaliDigits(hud.score)}
              </span>
            </div>
            {hud.highScore > 0 && (
              <>
                <span className="text-white/30" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1.5 text-xs text-sky-100/90">
                  <span>সেরা</span>
                  <span className="font-bold tabular-nums">
                    {toBengaliDigits(hud.highScore)}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-950/75 border border-white/20 text-white">
            {/* Hearts ("প্রাণ") */}
            <div className="flex items-center gap-1" aria-label={`প্রাণ ${hud.hearts}`}>
              {Array.from({ length: hud.maxHearts }).map((_, idx) => {
                const filled = idx < hud.hearts;
                return (
                  <Heart
                    key={idx}
                    className={`w-5 h-5 transition-transform duration-150 ${
                      filled
                        ? 'fill-rose-500 text-rose-400 scale-100'
                        : 'fill-slate-700/60 text-slate-500 scale-90'
                    }`}
                  />
                );
              })}
            </div>

            <span className="text-white/25" aria-hidden="true">
              |
            </span>

            {/* Breath Meter ("দম") */}
            <div className="flex-1 flex flex-col gap-1 min-w-[96px]">
              <div className="flex items-center justify-between text-[11px] font-semibold leading-none">
                <span className={hud.submergedWarning ? 'text-rose-300' : 'text-sky-100'}>
                  {hud.submergedWarning ? 'দম কম!' : 'দম'}
                </span>
                <span className="tabular-nums text-white/90">
                  {toBengaliDigits(hud.breath)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-colors duration-150 ${
                    hud.breath > 55
                      ? 'bg-emerald-400'
                      : hud.breath > 30
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.breath))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.gameState === 'TITLE_MENU' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-between px-4 pt-16 sm:pt-10 pb-6 pointer-events-none">
          <div className="w-full max-w-xl flex flex-col items-center text-center pointer-events-auto">
            {/* Bespoke Inline SVG Bengali Arcade Title Lockup */}
            <svg
              viewBox="0 0 560 128"
              className="w-full max-w-[490px] h-auto drop-shadow-[0_6px_0_rgba(15,23,42,0.35)]"
              role="img"
              aria-label="ডুবে গেলাম ভাসছি!"
            >
              <defs>
                <linearGradient id="titleGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FEF08A" />
                  <stop offset="55%" stopColor="#FACC15" />
                  <stop offset="100%" stopColor="#F97316" />
                </linearGradient>
              </defs>
              <text
                x="280"
                y="66"
                textAnchor="middle"
                fontFamily="'Baloo Da 2', 'Hind Siliguri', sans-serif"
                fontWeight="800"
                fontSize="58"
                stroke="#0F172A"
                strokeWidth="11"
                strokeLinejoin="round"
                fill="none"
              >
                ডুবে গেলাম ভাসছি!
              </text>
              <text
                x="280"
                y="66"
                textAnchor="middle"
                fontFamily="'Baloo Da 2', 'Hind Siliguri', sans-serif"
                fontWeight="800"
                fontSize="58"
                fill="url(#titleGrad)"
              >
                ডুবে গেলাম ভাসছি!
              </text>
              <path
                d="M105 90 Q 145 76, 185 90 T 265 90 T 345 90 T 425 90 T 460 86"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <text
                x="280"
                y="116"
                textAnchor="middle"
                fontFamily="'Hind Siliguri', sans-serif"
                fontWeight="700"
                fontSize="18"
                fill="#0F172A"
              >
                ট্যাপ করে ভাসতে থাকুন, পানির নিচে ডুবে যাবেন না!
              </text>
            </svg>

            {/* Primary Start CTA */}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleStartClick}
                className="px-10 py-4 rounded-2xl bg-amber-400 hover:bg-amber-300 active:translate-y-0.5 text-slate-950 font-display text-2xl font-extrabold border-3 border-slate-900 shadow-[0_5px_0_#0F172A] transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
              >
                খেলা শুরু করুন
              </button>
            </div>

            <div className="mt-3 flex flex-col items-center gap-0.5 rounded-xl bg-white/80 px-4 py-1.5 text-slate-900 shadow-sm border border-slate-900/10">
              <p className="text-sm font-bold">
                সেরা স্কোর: <span className="tabular-nums">{toBengaliDigits(hud.highScore)}</span>
              </p>
              <p className="text-xs font-bold text-sky-900">
                আজকের সেরা: <span className="tabular-nums">{toBengaliDigits(hud.dailyHighScore)}</span>
              </p>
            </div>
          </div>

          {/* Single Flat Control-Hint Line at Bottom */}
          <div className="pointer-events-auto px-4 py-2 rounded-xl bg-slate-950/75 text-white text-xs sm:text-sm font-medium border border-white/15 text-center">
            স্পেস / উপরের তীর / ক্লিক করে ভাসুন · বয়া (+৫০) ও ডাব (+২৫) ধরুন · Esc বিরতি
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.gameState === 'PAUSED' && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-sm rounded-3xl bg-white border-3 border-slate-900 shadow-[0_8px_0_#0F172A] p-6 text-center text-slate-900">
            <h2 className="font-display text-3xl font-extrabold">খেলা বিরতি</h2>
            <p className="mt-1 text-sm text-slate-600">
              বর্তমান স্কোর:{' '}
              <span className="font-bold tabular-nums text-slate-900">
                {toBengaliDigits(hud.score)}
              </span>
            </p>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-lg font-extrabold border-2 border-slate-900 shadow-[0_4px_0_#0F172A] cursor-pointer"
              >
                চালিয়ে যান
              </button>
              <button
                type="button"
                onClick={handleStartClick}
                className="w-full py-2.5 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-950 font-bold border-2 border-slate-900 cursor-pointer"
              >
                আবার শুরু করুন
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToMenu()}
                className="w-full py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-sm font-semibold cursor-pointer"
              >
                মূল মেনুতে ফিরুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.gameState === 'GAME_OVER' && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-md rounded-3xl bg-white border-3 border-slate-900 shadow-[0_8px_0_#0F172A] p-6 text-center text-slate-900">
            <h2 className="font-display text-4xl font-extrabold text-rose-600">
              ডুবে গেছেন!
            </h2>
            <p className="mt-1.5 text-base font-semibold text-slate-700">
              {hud.gameOverReason || 'এই ডুবে গেলাম!'}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 p-4 rounded-2xl bg-sky-50 border border-sky-200">
              <div>
                <div className="text-xs font-semibold text-slate-500">স্কোর</div>
                <div className="font-display text-3xl font-extrabold tabular-nums text-slate-900">
                  {toBengaliDigits(hud.score)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500">সেরা স্কোর</div>
                <div className="font-display text-3xl font-extrabold tabular-nums text-amber-600">
                  {toBengaliDigits(hud.highScore)}
                </div>
              </div>
            </div>

            {hud.isNewRecord && (
              <p className="mt-2.5 text-sm font-extrabold text-emerald-700">
                নতুন রেকর্ড! বাহ, মজা তো!
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleStartClick}
                className="inline-flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xl font-extrabold border-2 border-slate-900 shadow-[0_4px_0_#0F172A] cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>ডুবে গেছেন! আবার খেলুন</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.returnToMenu()}
                className="w-full py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-sm font-semibold cursor-pointer"
              >
                মূল মেনু
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
