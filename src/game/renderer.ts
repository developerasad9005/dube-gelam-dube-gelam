import type { ArticulatedCharacterSprite } from './characterSprite';
import type {
  Cloud,
  Collectible,
  FloatingScorePopup,
  Obstacle,
  Particle,
  Player,
  Seagull,
  SpeechBubble,
} from './types';

export interface RenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  time: number;
  waterBaseY: number;
  waveAmplitude: number;
  shakeX: number;
  shakeY: number;
  clouds: Cloud[];
  seagulls: Seagull[];
  player: Player;
  obstacles: Obstacle[];
  collectibles: Collectible[];
  particles: Particle[];
  popups: FloatingScorePopup[];
  bubble: SpeechBubble | null;
  isTitleScreen: boolean;
  characterSprite: ArticulatedCharacterSprite | null;
  nearSurface: boolean;
  isSinkingState: boolean;
}

export function getWaveY(x: number, waterBaseY: number, time: number, amp: number): number {
  return (
    waterBaseY +
    Math.sin(x * 0.015 + time * 3.1) * amp +
    Math.sin(x * 0.032 - time * 2.2) * (amp * 0.45)
  );
}

export function renderGameFrame(rc: RenderContext): void {
  const { ctx, width, height, time, waterBaseY, waveAmplitude, shakeX, shakeY } = rc;

  ctx.save();
  ctx.translate(shakeX, shakeY);

  // 1. Bright Blue Sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, waterBaseY + 40);
  skyGrad.addColorStop(0, '#0EA5E9');
  skyGrad.addColorStop(0.55, '#60CEFA');
  skyGrad.addColorStop(1, '#BAE6FD');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-20, -20, width + 40, waterBaseY + 80);

  // 2. Cheerful Sun & Rotating Rays
  drawSun(ctx, width * 0.85, Math.max(76, height * 0.14), time);

  // 3. Fluffy White Clouds
  for (const cloud of rc.clouds) {
    drawCloud(ctx, cloud.x, cloud.y, cloud.scale, cloud.layer);
  }

  // 4. Distant Seagulls
  for (const gull of rc.seagulls) {
    drawSeagull(ctx, gull.x, gull.y, gull.scale, gull.wingPhase);
  }

  // 5. Distant Tropical Horizon Island (subtle parallax silhouette)
  drawHorizonIsland(ctx, width, waterBaseY, time);

  // 6. Deep Water Base Layer (underneath entities so submerged items & face are visible)
  ctx.save();
  buildWaveClipPath(ctx, width, height, waterBaseY, time, waveAmplitude, 0);
  ctx.clip();

  const deepGrad = ctx.createLinearGradient(0, waterBaseY, 0, height);
  deepGrad.addColorStop(0, '#38BDF8');
  deepGrad.addColorStop(0.25, '#0284C7');
  deepGrad.addColorStop(0.7, '#0369A1');
  deepGrad.addColorStop(1, '#082F49');
  ctx.fillStyle = deepGrad;
  ctx.fillRect(0, waterBaseY - 30, width, height - waterBaseY + 50);

  // Sunlit underwater caustic shafts
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const shaftX = ((i * 260 - time * 24) % (width + 320)) - 120;
    const shaftGrad = ctx.createLinearGradient(shaftX, waterBaseY, shaftX + 90, height);
    shaftGrad.addColorStop(0, 'rgba(224, 242, 254, 0.22)');
    shaftGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(shaftX, waterBaseY - 15);
    ctx.lineTo(shaftX + 75, waterBaseY - 15);
    ctx.lineTo(shaftX + 165, height + 20);
    ctx.lineTo(shaftX + 35, height + 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Sandy ocean seabed hints at very bottom
  const bedGrad = ctx.createLinearGradient(0, height - 36, 0, height);
  bedGrad.addColorStop(0, 'rgba(12, 74, 110, 0)');
  bedGrad.addColorStop(1, 'rgba(2, 24, 43, 0.85)');
  ctx.fillStyle = bedGrad;
  ctx.fillRect(0, height - 36, width, 40);

  ctx.restore();

  // 7. Draw Collectibles (Coconuts & Life Rings)
  for (const item of rc.collectibles) {
    if (!item.collected) {
      drawCollectible(ctx, item, time);
    }
  }

  // 8. Draw Underwater & Surface Obstacles (Jellyfish, Driftwood, Speedboat)
  for (const obs of rc.obstacles) {
    if (obs.warningTimer > 0 && obs.kind === 'speedboat') {
      drawSpeedboatWarning(ctx, obs, width, waterBaseY, time);
    } else {
      drawObstacle(ctx, obs, time);
    }
  }

  // 9. Draw Expressive Full-Body Bangladeshi Character (drawn BEFORE translucent water overlay!)
  drawCharacter(
    ctx,
    rc.player,
    time,
    rc.isTitleScreen,
    rc.characterSprite,
    rc.nearSurface,
    rc.isSinkingState
  );

  // 10. Semi-Transparent Animated Wavy Water Overlay (viral water-filter look!)
  ctx.save();
  buildWaveClipPath(ctx, width, height, waterBaseY, time, waveAmplitude, 0);
  ctx.clip();

  const overlayGrad = ctx.createLinearGradient(0, waterBaseY - 12, 0, height);
  overlayGrad.addColorStop(0, 'rgba(34, 211, 238, 0.36)');
  overlayGrad.addColorStop(0.22, 'rgba(14, 165, 233, 0.44)');
  overlayGrad.addColorStop(0.75, 'rgba(3, 105, 161, 0.54)');
  overlayGrad.addColorStop(1, 'rgba(7, 89, 133, 0.68)');
  ctx.fillStyle = overlayGrad;
  ctx.fillRect(0, waterBaseY - 30, width, height - waterBaseY + 50);

  // Subtle horizontal refraction ripples over submerged face & objects
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.2)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    const ry = waterBaseY + 24 + row * 36;
    if (ry > height) break;
    ctx.beginPath();
    for (let rx = 0; rx <= width; rx += 32) {
      const yOff = Math.sin(rx * 0.025 + time * (2.2 + row * 0.3) + row) * 3.5;
      if (rx === 0) ctx.moveTo(rx, ry + yOff);
      else ctx.lineTo(rx, ry + yOff);
    }
    ctx.stroke();
  }

  // Secondary overlapping wave band near surface for extra depth
  ctx.fillStyle = 'rgba(103, 232, 249, 0.18)';
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width + 20; x += 20) {
    const y2 =
      waterBaseY +
      8 +
      Math.sin(x * 0.019 - time * 2.7 + 1.4) * (waveAmplitude * 0.85);
    ctx.lineTo(x, y2);
  }
  ctx.lineTo(width + 20, height);
  ctx.closePath();
  ctx.fill();

  // Rising underwater air bubbles rendered strictly inside the water volume!
  drawUnderwaterBubbles(ctx, rc.particles);

  ctx.restore();

  // 11. Bright Frothy Wave Crest Line at Surface
  ctx.save();
  ctx.beginPath();
  for (let x = 0; x <= width + 16; x += 14) {
    const wy = getWaveY(x, waterBaseY, time, waveAmplitude);
    if (x === 0) ctx.moveTo(x, wy);
    else ctx.lineTo(x, wy);
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.restore();

  // 12. Particles (Splash droplets, bubbles, sparkles, hit rings)
  drawParticles(ctx, rc.particles);

  // 13. Floating Score Popups
  for (const pop of rc.popups) {
    const progress = 1 - pop.life / pop.maxLife;
    const alpha = pop.life < 0.25 ? pop.life / 0.25 : 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = '800 22px "Baloo Da 2", "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.strokeText(pop.text, pop.x, pop.y - progress * 34);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y - progress * 34);
    ctx.restore();
  }

  // 14. Viral Comic Speech Bubble (always crisp above water!)
  if (rc.bubble) {
    drawSpeechBubble(ctx, rc.bubble, rc.player, width);
  }

  ctx.restore();
}

function buildWaveClipPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  waterBaseY: number,
  time: number,
  amp: number,
  yOffset: number
): void {
  ctx.beginPath();
  ctx.moveTo(-20, height + 20);
  ctx.lineTo(-20, getWaveY(0, waterBaseY, time, amp) + yOffset);
  for (let x = 0; x <= width + 24; x += 16) {
    const wy = getWaveY(x, waterBaseY, time, amp) + yOffset;
    ctx.lineTo(x, wy);
  }
  ctx.lineTo(width + 24, height + 20);
  ctx.closePath();
}

function drawSun(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);

  // Soft outer glow
  const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 95);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.65)');
  glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 95, 0, Math.PI * 2);
  ctx.fill();

  // Rotating rays
  ctx.save();
  ctx.rotate(time * 0.15);
  ctx.fillStyle = 'rgba(254, 240, 138, 0.35)';
  for (let i = 0; i < 10; i++) {
    ctx.rotate((Math.PI * 2) / 10);
    ctx.beginPath();
    ctx.moveTo(-6, 36);
    ctx.lineTo(0, 56);
    ctx.lineTo(6, 36);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Sun core
  ctx.fillStyle = '#FDE047';
  ctx.beginPath();
  ctx.arc(0, 0, 32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FEF9C3';
  ctx.beginPath();
  ctx.arc(-8, -8, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  layer: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = layer === 0 ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.94)';

  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.arc(24, -8, 30, 0, Math.PI * 2);
  ctx.arc(54, -2, 24, 0, Math.PI * 2);
  ctx.arc(72, 10, 18, 0, Math.PI * 2);
  ctx.arc(-20, 10, 18, 0, Math.PI * 2);
  ctx.fill();

  // Flat fluffy bottom
  ctx.fillRect(-20, 6, 92, 22);
  ctx.restore();
}

function drawSeagull(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  phase: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const flap = Math.sin(phase) * 6;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-12, flap);
  ctx.quadraticCurveTo(-5, -6, 0, 0);
  ctx.quadraticCurveTo(5, -6, 12, flap);
  ctx.stroke();
  ctx.restore();
}

function drawHorizonIsland(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterBaseY: number,
  time: number
): void {
  const ix = ((width * 0.75 - time * 8) % (width + 420)) - 210;
  const iy = waterBaseY + 2;

  ctx.save();
  ctx.fillStyle = 'rgba(14, 116, 144, 0.25)';
  ctx.beginPath();
  ctx.moveTo(ix - 75, iy + 6);
  ctx.quadraticCurveTo(ix, iy - 18, ix + 75, iy + 6);
  ctx.closePath();
  ctx.fill();

  // Tiny palm silhouettes
  ctx.strokeStyle = 'rgba(14, 116, 144, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ix - 10, iy - 6);
  ctx.quadraticCurveTo(ix - 16, iy - 28, ix - 22, iy - 38);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(ix + 12, iy - 4);
  ctx.quadraticCurveTo(ix + 18, iy - 24, ix + 24, iy - 33);
  ctx.stroke();
  ctx.restore();
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  p: Player,
  time: number,
  isTitleScreen: boolean,
  characterSprite: ArticulatedCharacterSprite | null,
  nearSurface: boolean,
  isSinkingState: boolean
): void {
  if (p.invulnTimer > 0 && Math.floor(time * 16) % 2 === 0 && p.hitFlashTimer <= 0) {
    ctx.save();
    ctx.globalAlpha = 0.6;
  } else {
    ctx.save();
  }

  const isCool = p.mood === 'cool';
  const isPanicked = !isCool && (isSinkingState || p.mood === 'panicked' || p.mood === 'hurt');
  const isSwimmingUp = p.vy < -40 || p.armSplashTimer > 0;

  // Frantic rocking tilt & squash/stretch when sinking
  const rockTilt = isPanicked ? Math.sin(time * 20) * 0.085 : 0;
  const franticSquash = isPanicked ? Math.sin(time * 24) * 0.045 : 0;

  ctx.translate(p.x, p.y);
  ctx.rotate(p.rotation + rockTilt);
  ctx.scale(p.scaleX * (1 + franticSquash), p.scaleY * (1 - franticSquash));

  if (characterSprite) {
    const H = 154;
    const W = H * (characterSprite.width / characterSprite.height);
    const drawX = -W * 0.5;
    const drawY = -H * 0.28;

    // Articulated limb rotations based on state
    let leftArmAngle = Math.sin(time * 4.5) * 0.11;
    let rightArmAngle = -Math.sin(time * 4.5) * 0.11;
    let leftLegAngle = Math.sin(time * 4.0) * 0.08;
    let rightLegAngle = -Math.sin(time * 4.0) * 0.08;

    if (isPanicked) {
      // State 1: Sinking - Frantic rapid paddling arms & kicking feet!
      leftArmAngle = Math.sin(time * 26) * 0.46 - 0.12;
      rightArmAngle = -Math.sin(time * 26) * 0.46 + 0.12;
      leftLegAngle = Math.sin(time * 30) * 0.36;
      rightLegAngle = -Math.sin(time * 30) * 0.36;
    } else if (isCool) {
      // State 3: Happy/Bonus - Celebratory bounce!
      leftArmAngle = Math.sin(time * 12) * 0.22 - 0.14;
      rightArmAngle = -Math.sin(time * 12) * 0.22 + 0.14;
      leftLegAngle = Math.sin(time * 10) * 0.14;
      rightLegAngle = -Math.sin(time * 10) * 0.14;
    } else if (isSwimmingUp) {
      // State 2: Floating/Rising - Relaxed gentle upward stroke
      leftArmAngle = Math.sin(time * 8) * 0.16 - 0.15;
      rightArmAngle = -Math.sin(time * 8) * 0.16 + 0.15;
      leftLegAngle = Math.sin(time * 7) * 0.12;
      rightLegAngle = -Math.sin(time * 7) * 0.12;
    }

    const drawLimb = (
      seg: HTMLCanvasElement,
      pivot: { x: number; y: number },
      angle: number
    ) => {
      const px = drawX + pivot.x * W;
      const py = drawY + pivot.y * H;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.translate(-px, -py);
      ctx.drawImage(seg, drawX, drawY, W, H);
      ctx.restore();
    };

    // Draw articulated full body: legs behind pelvis -> torso+head -> arms at shoulders
    drawLimb(characterSprite.leftLeg, characterSprite.leftHip, leftLegAngle);
    drawLimb(characterSprite.rightLeg, characterSprite.rightHip, rightLegAngle);
    ctx.drawImage(characterSprite.body, drawX, drawY, W, H);
    drawLimb(characterSprite.leftArm, characterSprite.leftShoulder, leftArmAngle);
    drawLimb(characterSprite.rightArm, characterSprite.rightShoulder, rightArmAngle);

    // Subtle red hit flash on damage
    if (p.hitFlashTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, drawY + H * 0.14, W * 0.22, H * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 1. Dynamic Animated Eyes aligned precisely behind his glasses
    const leftEyeX = drawX + 0.459 * W;
    const leftEyeY = drawY + 0.119 * H;
    const rightEyeX = drawX + 0.556 * W;
    const rightEyeY = drawY + 0.12 * H;

    const blinkPhase = time % 3.4;
    const isBlinking = !isPanicked && !isCool && blinkPhase > 3.24;

    const drawAnimatedEye = (ex: number, ey: number) => {
      ctx.save();
      ctx.translate(ex, ey);

      if (isCool) {
        // Happy squinting curved eyes (^ ^) during 'বাহ, মজা তো!'
        ctx.fillStyle = '#E5A270';
        ctx.beginPath();
        ctx.ellipse(0, 0.4, W * 0.042, H * 0.015, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#1E120A';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 1.4, W * 0.033, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (isBlinking) {
        // Natural closed eyelid blink
        ctx.fillStyle = '#E5A270';
        ctx.beginPath();
        ctx.ellipse(0, 0, W * 0.042, H * 0.014, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#3B1F0E';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -0.4, W * 0.034, 0.15, Math.PI - 0.15);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Expressive animated sclera + pupil behind glasses
      const rx = isPanicked ? W * 0.043 : isSwimmingUp ? W * 0.04 : W * 0.036;
      const ry = isPanicked ? H * 0.019 : isSwimmingUp ? H * 0.016 : H * 0.014;

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      let px = Math.sin(time * 2.1) * 0.85;
      let py = 0;
      let pupilR = 1.85;

      if (isPanicked) {
        px = Math.sin(time * 40) * 1.15;
        py = Math.cos(time * 32) * 0.7;
        pupilR = 1.5;
      } else if (isSwimmingUp) {
        px = Math.sin(time * 8) * 0.55;
        py = -1.1;
        pupilR = 1.95;
      }

      ctx.fillStyle = '#1E120A';
      ctx.beginPath();
      ctx.arc(px, py, pupilR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(px + 0.7, py - 0.7, 0.75, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glass lens sheen over the eye so glasses stay in front
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.7, -ry * 0.8);
      ctx.lineTo(rx * 0.4, ry * 0.9);
      ctx.stroke();

      ctx.restore();
    };

    drawAnimatedEye(leftEyeX, leftEyeY);
    drawAnimatedEye(rightEyeX, rightEyeY);

    // 2. Mouth Expressions aligned over his mouth (Big Toothy Smile / Wiggling Tongue / Panicked O)
    const mouthX = drawX + 0.506 * W;
    const mouthY = drawY + 0.185 * H;

    if (isCool) {
      // State 3: 'বাহ, মজা তো!' -> Big hilarious wide toothy grin (দাঁত বের করা হাসি), NO tongue!
      ctx.save();
      ctx.translate(mouthX, mouthY - 0.5);

      const grinW = 10.5;
      const grinH = 7.2;

      // Dark smile interior
      ctx.fillStyle = '#450A0A';
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-grinW, -1.5);
      ctx.quadraticCurveTo(0, -3.0, grinW, -1.5);
      ctx.quadraticCurveTo(grinW * 0.85, grinH, 0, grinH);
      ctx.quadraticCurveTo(-grinW * 0.85, grinH, -grinW, -1.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Clip inside smile for clear bright white upper & lower teeth!
      ctx.save();
      ctx.clip();

      // Upper teeth row
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(-grinW, -3.2, grinW * 2, 4.2, 1.5);
      ctx.fill();

      // Lower teeth row
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(-grinW * 0.82, grinH - 3.0, grinW * 1.64, 3.6, 1.5);
      ctx.fill();

      // Subtle vertical tooth lines for comic clarity
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 0.9;
      [-5, -1.8, 1.8, 5].forEach((tx) => {
        ctx.beginPath();
        ctx.moveTo(tx, -2.5);
        ctx.lineTo(tx, 1.0);
        ctx.stroke();
      });

      ctx.restore();

      // Re-stroke mouth outline cleanly
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-grinW, -1.5);
      ctx.quadraticCurveTo(0, -3.0, grinW, -1.5);
      ctx.quadraticCurveTo(grinW * 0.85, grinH, 0, grinH);
      ctx.quadraticCurveTo(-grinW * 0.85, grinH, -grinW, -1.5);
      ctx.stroke();

      ctx.restore();
    } else if (isPanicked) {
      // State 1: Sinking panicked O-mouth
      ctx.save();
      ctx.translate(mouthX, mouthY);
      const wobble = Math.sin(time * 28) * 0.7;
      ctx.fillStyle = '#450A0A';
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.8 + wobble, 5.2 - wobble * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(Math.sin(time * 28) * 0.9, 2.2, 2.9, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (isSwimmingUp || nearSurface || isTitleScreen) {
      // State 2: Floating/Rising -> Funny wiggling pink tongue sticking out!
      ctx.save();
      ctx.translate(mouthX, mouthY);

      ctx.fillStyle = '#450A0A';
      ctx.strokeStyle = '#1E1B18';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.4, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.roundRect(-4.2, -3.1, 8.4, 1.8, 0.8);
      ctx.fill();

      const speed = isSwimmingUp ? 25 : 16;
      const amp = isSwimmingUp ? 3.2 : 2.3;
      const wiggleX = Math.sin(time * speed) * amp;
      const bobLen = (isSwimmingUp ? 9.6 : 8.2) + Math.sin(time * 14) * 1.2;

      const tongueGrad = ctx.createLinearGradient(0, 0, wiggleX, bobLen);
      tongueGrad.addColorStop(0, '#FB7185');
      tongueGrad.addColorStop(1, '#E11D48');

      ctx.fillStyle = tongueGrad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-3.6, 0.4);
      ctx.quadraticCurveTo(-4.0 + wiggleX * 0.45, bobLen * 0.65, wiggleX, bobLen);
      ctx.quadraticCurveTo(4.0 + wiggleX * 0.45, bobLen * 0.65, 3.6, 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#9F1239';
      ctx.lineWidth = 1.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 1.2);
      ctx.quadraticCurveTo(wiggleX * 0.45, bobLen * 0.55, wiggleX * 0.85, bobLen * 0.82);
      ctx.stroke();

      ctx.restore();
    }

    // Panic sweat drop near temple when sinking
    if (isPanicked && p.submergedRatio < 0.7) {
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#0284C7';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(19, drawY + 12);
      ctx.quadraticCurveTo(23, drawY + 19, 19, drawY + 21.5);
      ctx.quadraticCurveTo(15, drawY + 19, 19, drawY + 12);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  const r = p.radius; // Fallback cartoon geometry while PNG loads

  // Shoulders & colorful Bangladeshi striped panjabi / shirt collar
  ctx.save();
  ctx.fillStyle = '#F97316'; // Vibrant festive orange shirt
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.92, r * 0.95, r * 0.56, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(r * 0.95, r * 1.18);
  ctx.lineTo(-r * 0.95, r * 1.18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White traditional panjabi collar trim
  ctx.fillStyle = '#FFFBEB';
  ctx.beginPath();
  ctx.moveTo(-12, r * 0.55);
  ctx.lineTo(0, r * 0.95);
  ctx.lineTo(12, r * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Splashing waving arms (kick/paddle animation!)
  const armKick = p.armSplashTimer > 0 ? Math.sin(time * 28) * 0.65 : Math.sin(time * 5) * 0.18;
  const waveHello = isTitleScreen ? Math.sin(time * 6) * 0.55 - 0.6 : armKick;

  // Left arm
  ctx.save();
  ctx.translate(-r * 0.85, r * 0.8);
  ctx.rotate(-0.4 + armKick);
  ctx.fillStyle = '#D99B66';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-18, -6, 20, 11, 6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Right arm (waves happily on title screen, paddles in game)
  ctx.save();
  ctx.translate(r * 0.85, r * 0.8);
  ctx.rotate(0.4 - waveHello);
  ctx.fillStyle = '#D99B66';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-2, -6, 20, 11, 6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Neck
  ctx.fillStyle = '#C98954';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.roundRect(-9, r * 0.45, 18, 18, 5);
  ctx.fill();
  ctx.stroke();

  // Expressive Cartoon Bangladeshi Head
  // Ears
  ctx.fillStyle = '#D99B66';
  ctx.beginPath();
  ctx.ellipse(-r * 0.94, 4, 7, 10, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(r * 0.94, 4, 7, 10, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head (Expressive slightly chubby round face!)
  const headGrad = ctx.createRadialGradient(-8, -10, 6, 0, 0, r * 1.1);
  headGrad.addColorStop(0, '#E8B17E');
  headGrad.addColorStop(1, '#CE8C55');
  ctx.fillStyle = p.hitFlashTimer > 0 ? '#FCA5A5' : headGrad;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.96, r * 1.03, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Cheek blush
  ctx.fillStyle = p.mood === 'panicked' ? 'rgba(239, 68, 68, 0.28)' : 'rgba(244, 114, 182, 0.25)';
  ctx.beginPath();
  ctx.ellipse(-16, 10, 6.5, 4, 0, 0, Math.PI * 2);
  ctx.ellipse(16, 10, 6.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lush wavy dark hair (bounces slightly with velocity!)
  const hairBounce = Math.max(-4, Math.min(4, p.vy * 0.01));
  ctx.fillStyle = '#1E1B18';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, -6);
  ctx.quadraticCurveTo(-r * 1.04, -r * 0.72 + hairBounce, -10, -r * 1.06 + hairBounce);
  ctx.quadraticCurveTo(4, -r * 1.25 + hairBounce, 18, -r * 0.96 + hairBounce);
  ctx.quadraticCurveTo(r * 1.02, -r * 0.68 + hairBounce, r * 0.92, -5);
  ctx.quadraticCurveTo(r * 0.6, -18, 12, -16);
  ctx.quadraticCurveTo(-6, -24, -r * 0.68, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hair shine curl
  ctx.strokeStyle = '#52525B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-4, -r * 0.75 + hairBounce, 9, Math.PI * 1.1, Math.PI * 1.7);
  ctx.stroke();

  // Eyebrows
  ctx.strokeStyle = '#1E1B18';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  if (isPanicked) {
    // Raised worried slanted eyebrows
    ctx.beginPath();
    ctx.moveTo(-18, -12);
    ctx.lineTo(-7, -16);
    ctx.moveTo(7, -16);
    ctx.lineTo(18, -12);
    ctx.stroke();
  } else {
    // Expressive arched happy brows
    ctx.beginPath();
    ctx.moveTo(-18, -12);
    ctx.quadraticCurveTo(-12, -17, -6, -13);
    ctx.moveTo(6, -13);
    ctx.quadraticCurveTo(12, -17, 18, -12);
    ctx.stroke();
  }

  // Eyes
  if (isCool) {
    // Cool meme sunglasses on bonus!
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-22, -9, 19, 13, 4);
    ctx.roundRect(3, -9, 19, 13, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3, -4);
    ctx.lineTo(3, -4);
    ctx.stroke();
    // White reflection diagonal
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, -6);
    ctx.lineTo(-12, 1);
    ctx.moveTo(7, -6);
    ctx.lineTo(13, 1);
    ctx.stroke();
  } else if (p.mood === 'hurt') {
    // X_X comic dizzy eyes
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    [-11, 11].forEach((ex) => {
      ctx.beginPath();
      ctx.moveTo(ex - 4, -7);
      ctx.lineTo(ex + 4, 1);
      ctx.moveTo(ex + 4, -7);
      ctx.lineTo(ex - 4, 1);
      ctx.stroke();
    });
  } else if (isPanicked) {
    // Tightly panicked / wide comic eyes when sinking
    const jitter = Math.sin(time * 36) * 0.8;
    [-11, 11].forEach((ex) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex, -3, 7.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ex + 1 + jitter, -4, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + 2.2, -5.2, 1.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    // Classic viral meme closed happy eyes (^ ^) with relaxed smile!
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    [-11, 11].forEach((ex) => {
      ctx.beginPath();
      ctx.arc(ex, -1, 6.2, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    });
  }

  // Expressive Nose
  ctx.strokeStyle = '#8D5524';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(1, 5, 4, -0.3, Math.PI * 0.85);
  ctx.stroke();

  // Iconic Bangladeshi Mustache!
  ctx.fillStyle = '#1E1B18';
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.quadraticCurveTo(-8, 6, -15, 13);
  ctx.quadraticCurveTo(-7, 15, 0, 12.5);
  ctx.quadraticCurveTo(7, 15, 15, 13);
  ctx.quadraticCurveTo(8, 6, 0, 10);
  ctx.fill();

  // Expressive Mouth
  if (isPanicked) {
    // Wide panicked shouting 'O' mouth!
    const wobble = Math.sin(time * 28) * 1.2;
    ctx.fillStyle = '#7F1D1D';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 20, 7 + wobble, 8.5 - wobble * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little tongue
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.ellipse(0, 24, 4, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Big cheerful viral grin with white teeth!
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 15, 11, 0.1, Math.PI - 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Sweat drop when panicked near surface
  if (isPanicked && p.submergedRatio < 0.7) {
    ctx.fillStyle = '#BAE6FD';
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(22, -16);
    ctx.quadraticCurveTo(27, -8, 22, -5);
    ctx.quadraticCurveTo(17, -8, 22, -16);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawCollectible(ctx: CanvasRenderingContext2D, item: Collectible, time: number): void {
  ctx.save();
  ctx.translate(item.x, item.y);
  const tilt = Math.sin(time * 3.5 + item.phase) * 0.14;
  ctx.rotate(tilt);

  if (item.kind === 'lifering') {
    const r = item.radius;
    // Soft glow aura
    ctx.fillStyle = 'rgba(251, 146, 60, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
    ctx.fill();

    // Outer white ring
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4 Red-Orange safety stripes
    ctx.fillStyle = '#F97316';
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI / 2) - 0.34;
      const a1 = i * (Math.PI / 2) + 0.34;
      ctx.beginPath();
      ctx.arc(0, 0, r - 1.5, a0, a1);
      ctx.arc(0, 0, r * 0.45, a1, a0, true);
      ctx.closePath();
      ctx.fill();
    }

    // Inner hole (cutout illusion with cyan water tint)
    ctx.fillStyle = 'rgba(14, 165, 233, 0.55)';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // ডাব (Bangladeshi Green Coconut with straw!)
    const r = item.radius;
    ctx.fillStyle = 'rgba(132, 204, 22, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
    ctx.fill();

    // Straw sticking out
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(3, -r * 0.55);
    ctx.lineTo(10, -r * 1.18);
    ctx.lineTo(18, -r * 1.25);
    ctx.stroke();

    // Coconut body
    const cocoGrad = ctx.createRadialGradient(-5, -6, 3, 0, 0, r);
    cocoGrad.addColorStop(0, '#A3E635');
    cocoGrad.addColorStop(0.65, '#4D7C0F');
    cocoGrad.addColorStop(1, '#365314');
    ctx.fillStyle = cocoGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 2, r * 0.88, r * 1.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cut top opening
    ctx.fillStyle = '#ECFCCB';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.58, r * 0.48, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, time: number): void {
  ctx.save();
  ctx.translate(obs.x, obs.y);

  if (obs.kind === 'jellyfish') {
    const pulse = Math.sin(time * 6 + obs.phase) * 0.12;
    ctx.scale(1 + pulse, 1 - pulse * 0.7);

    // Trailing tentacles
    ctx.strokeStyle = '#F43F5E';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let t = -2; t <= 2; t++) {
      const tx = t * 6.5;
      const sway = Math.sin(time * 8 + t + obs.phase) * 5;
      ctx.beginPath();
      ctx.moveTo(tx, 6);
      ctx.quadraticCurveTo(tx + sway, 22, tx - sway * 0.6, 36);
      ctx.stroke();
    }

    // Translucent glowing bell
    const bellGrad = ctx.createRadialGradient(-4, -6, 3, 0, 0, 26);
    bellGrad.addColorStop(0, '#FDA4AF');
    bellGrad.addColorStop(0.7, '#FB7185');
    bellGrad.addColorStop(1, '#BE123C');
    ctx.fillStyle = bellGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 4, 24, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(24, 12, 12, 9);
    ctx.quadraticCurveTo(0, 14, -12, 9);
    ctx.quadraticCurveTo(-24, 12, -24, 4);
    ctx.fill();
    ctx.stroke();

    // Angry little jellyfish eyes
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(-7, -3, 2.5, 0, Math.PI * 2);
    ctx.arc(7, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (obs.kind === 'driftwood') {
    const tilt = Math.sin(time * 2.5 + obs.phase) * 0.1;
    ctx.rotate(tilt);

    const w = obs.width;
    const h = obs.height;
    // Wooden log body
    const logGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    logGrad.addColorStop(0, '#A16207');
    logGrad.addColorStop(0.5, '#854D0E');
    logGrad.addColorStop(1, '#451A03');
    ctx.fillStyle = logGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 10);
    ctx.fill();
    ctx.stroke();

    // Wood grain & cut end
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.ellipse(-w / 2 + 8, 0, 6, h / 2 - 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Little sprouting leaf on the driftwood
    ctx.fillStyle = '#4ADE80';
    ctx.beginPath();
    ctx.ellipse(8, -h / 2 - 5, 9, 4.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (obs.kind === 'speedboat') {
    const tilt = Math.sin(time * 14 + obs.phase) * 0.05;
    ctx.rotate(tilt);

    const w = obs.width;
    const h = obs.height;

    // White foam spray behind speedboat (right side since boat travels right-to-left)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    for (let s = 0; s < 4; s++) {
      ctx.beginPath();
      ctx.arc(w * 0.48 + s * 11, 6 + Math.sin(time * 20 + s) * 3, 7 - s * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Driver silhouette
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(8, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(1, -7, 14, 14, 4);
    ctx.fill();

    // Windshield
    ctx.fillStyle = '#38BDF8';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-18, -2);
    ctx.lineTo(-4, -14);
    ctx.lineTo(4, -14);
    ctx.lineTo(4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sleek Speedboat Hull (red & white racing stripes)
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(-w * 0.54, 0); // Sharp bow pointing left
    ctx.lineTo(w * 0.48, -4);
    ctx.lineTo(w * 0.46, h * 0.48);
    ctx.quadraticCurveTo(0, h * 0.55, -w * 0.42, h * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // White racing stripe
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-w * 0.35, 3);
    ctx.lineTo(w * 0.44, 1);
    ctx.lineTo(w * 0.43, 8);
    ctx.lineTo(-w * 0.32, 9);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawSpeedboatWarning(
  ctx: CanvasRenderingContext2D,
  obs: Obstacle,
  width: number,
  waterBaseY: number,
  time: number
): void {
  const pulse = 0.65 + Math.sin(time * 18) * 0.35;
  const wy = waterBaseY - 12;

  ctx.save();
  // Dashed danger lane preview
  ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 * pulse})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(width - 40, wy);
  ctx.lineTo(width * 0.45, wy);
  ctx.stroke();
  ctx.setLineDash([]);

  // Warning badge on right edge
  const bx = width - 108;
  const by = wy - 28;
  ctx.fillStyle = `rgba(220, 38, 38, ${0.9 * pulse})`;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(bx - 54, by - 20, 142, 38, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 15px "Hind Siliguri", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚠ স্পিডবোট আসছে!', bx + 17, by - 1);
  ctx.restore();
}

function drawUnderwaterBubbles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const pt of particles) {
    if (!pt.active || pt.kind !== 'bubble') continue;
    const t = pt.life / pt.maxLife;
    const fadeIn = Math.min(1, (1 - t) * 8 + 0.35);
    const fadeOut = Math.min(1, t * 4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.alpha * fadeIn * fadeOut));

    // Translucent cyan-tinted air bubble body
    ctx.fillStyle = 'rgba(224, 242, 254, 0.32)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = Math.max(1.1, pt.size * 0.28);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp top-left specular bubble highlight
    if (pt.size >= 1.8) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.beginPath();
      ctx.arc(
        pt.x - pt.size * 0.34,
        pt.y - pt.size * 0.34,
        Math.max(0.7, pt.size * 0.26),
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  for (const pt of particles) {
    if (!pt.active || pt.kind === 'bubble') continue;
    const t = pt.life / pt.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.alpha * t));

    if (pt.kind === 'ring') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1 + (1 - t) * 2.2), 0, Math.PI * 2);
      ctx.stroke();
    } else if (pt.kind === 'sparkle') {
      ctx.fillStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      ctx.rotate((1 - t) * 4);
      ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size);
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bubble: SpeechBubble,
  player: Player,
  canvasWidth: number
): void {
  ctx.save();

  ctx.font = '800 19px "Baloo Da 2", "Hind Siliguri", sans-serif';
  const metrics = ctx.measureText(bubble.text);
  const padX = 16;
  const bw = Math.max(150, metrics.width + padX * 2);
  const bh = 46;

  // Position cleanly above & slightly right of player head, clamped inside viewport
  const rawX = player.x + 22;
  const bx = Math.max(16, Math.min(canvasWidth - bw - 16, rawX - bw * 0.25));
  const by = Math.max(72, player.y - 48 - bh - 16);

  const fade = bubble.timer < 0.22 ? bubble.timer / 0.22 : 1;
  const scale = bubble.popScale * (0.94 + fade * 0.06);

  const cx = bx + bw / 2;
  const cy = by + bh / 2;

  ctx.globalAlpha = Math.max(0, Math.min(1, fade));
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Comic drop shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.roundRect(bx + 4, by + 5, bw, bh, 14);
  ctx.fill();

  // Bubble body
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 14);
  ctx.fill();
  ctx.stroke();

  // Comic pointer tail toward player's mouth
  const tailBaseX = Math.max(bx + 22, Math.min(bx + bw - 26, player.x + 8));
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(tailBaseX - 8, by + bh - 2);
  ctx.lineTo(player.x + 4, Math.min(by + bh + 16, player.y - 36));
  ctx.lineTo(tailBaseX + 9, by + bh - 2);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(tailBaseX - 8, by + bh);
  ctx.lineTo(player.x + 4, Math.min(by + bh + 16, player.y - 36));
  ctx.lineTo(tailBaseX + 9, by + bh);
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Dialogue text color matched to emotional tone
  ctx.fillStyle =
    bubble.key === 'sinking'
      ? '#DC2626'
      : bubble.key === 'floating'
      ? '#0F766E'
      : '#D97706';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bubble.text, bx + bw / 2, by + bh / 2 + 1);

  ctx.restore();
}
