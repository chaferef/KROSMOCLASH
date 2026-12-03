import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ARENA_THEMES, ARENA_THEME_BY_ID, type ArenaThemeDef } from '../data/arenas';
import { CLASS_BY_ID, ELEMENT_LABELS } from '../data/classes';
import {
  getTerrainZoneConfig,
  getTileTerrainKind,
  isHillTile,
  isMassiveDamageEvent,
  isObstacle,
  type TileTerrainKind,
} from '../engine/combat';
import type { ArenaState, ArenaThemeId, BoardEntity, Combatant, CombatEvent, GridPos, SpellElement } from '../types/game';
import { createArenaTextureSet, type ArenaTextureSet } from '../utils/arenaTextures';
import { resolveAssetUrl } from '../utils/assetUrl';
import { getClassSpriteCanvas, getSummonSpriteCanvas } from '../utils/sprites';

interface ArenaCanvasProps {
  arenaState: ArenaState;
  pendingEvents: CombatEvent[];
  onEventsConsumed: () => void;
  isPaused: boolean;
  spriteTick?: number;
  streamMode?: boolean;
  onSelectTheme?: (themeId: ArenaThemeId) => void;
}

interface VisualFighterState {
  renderX: number;
  renderY: number;
  hitFlash: number;
  lunge: number;
  hopOffset: number;
  koFade: number;
}

interface ActiveProjectile {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  duration: number;
  color: string;
  label?: string;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
  scale: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  life: number;
}

interface CssParticle {
  id: string;
  x: number;
  y: number;
  px: number;
  py: number;
  size: number;
  color: string;
}

interface TileTerrainMark {
  gx: number;
  gy: number;
  zone: TileTerrainKind;
  aestheticEffect: 'buff' | 'debuff';
  element?: SpellElement;
  intensity: number;
  seed: number;
  age: number;
  duration: number;
}

const SPELL_COLORS: Record<SpellElement, string> = {
  fuego: '#F97316',
  agua: '#38BDF8',
  tierra: '#84CC16',
  aire: '#34D399',
};

const MAX_PARTICLES = 160;

export function ArenaCanvas({
  arenaState,
  pendingEvents,
  onEventsConsumed,
  isPaused,
  spriteTick = 0,
  streamMode = false,
  onSelectTheme,
}: ArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cssParticles, setCssParticles] = useState<CssParticle[]>([]);

  const stateRef = useRef(arenaState);
  stateRef.current = arenaState;

  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;

  const streamModeRef = useRef(streamMode);
  streamModeRef.current = streamMode;

  const fighterVisRef = useRef<Record<string, VisualFighterState>>({});
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const floatTextsRef = useRef<FloatingText[]>([]);
  const tileMarksRef = useRef<TileTerrainMark[]>([]);
  const traumaRef = useRef(0);
  const hitstopRef = useRef(0);
  const particlesRef = useRef<Particle[]>(
    Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      color: '#FACC15',
      age: 0,
      life: 0.4,
    })),
  );
  const particleCursorRef = useRef(0);
  const lastSizeRef = useRef({ width: 640, height: 640 });
  const forceRedrawRef = useRef(true);

  useEffect(() => {
    if (
      arenaState.turnNumber === 1 &&
      arenaState.spellHistory.length === 0 &&
      arenaState.entities.length === 0 &&
      !arenaState.lastWinnerUsername
    ) {
      tileMarksRef.current = [];
    }
    forceRedrawRef.current = true;
  }, [arenaState, spriteTick, streamMode]);

  // Square 1:1 grid projection centered inside the canvas with safe corner margins
  const getBoardMetrics = (width: number, height: number, gridSize: number) => {
    const side = Math.min(width, height);
    const padX = side * 0.095;
    const padTop = side * 0.135;
    const padBottom = side * 0.075;
    const boardSize = Math.max(160, Math.min(width - padX * 2, height - padTop - padBottom));
    const tileSize = boardSize / gridSize;
    const boardLeft = (width - boardSize) * 0.5;
    const boardTop = padTop + (height - padTop - padBottom - boardSize) * 0.5;
    return { side, boardSize, tileSize, boardLeft, boardTop };
  };

  const gridToScreen = (gx: number, gy: number, width: number, height: number, gridSize: number) => {
    const { tileSize, boardLeft, boardTop } = getBoardMetrics(width, height, gridSize);
    const sx = boardLeft + (gx + 0.5) * tileSize;
    const sy = boardTop + (gy + 0.5) * tileSize;
    return { sx, sy, tileW: tileSize, tileH: tileSize };
  };

  // Ingest new combat events into visual cues
  useEffect(() => {
    if (pendingEvents.length === 0) return;

    const { width, height } = lastSizeRef.current;
    const gSize = stateRef.current.gridSize;

    const spawnBurst = (gx: number, gy: number, color: string, count: number, speed = 110) => {
      const { sx, sy } = gridToScreen(gx, gy, width, height, gSize);
      const pool = particlesRef.current;
      for (let i = 0; i < count; i++) {
        const idx = particleCursorRef.current;
        particleCursorRef.current = (idx + 1) % MAX_PARTICLES;
        const p = pool[idx];
        const ang = Math.random() * Math.PI * 2;
        const mag = speed * (0.35 + Math.random() * 0.85);
        p.active = true;
        p.x = sx;
        p.y = sy - 12;
        p.vx = Math.cos(ang) * mag;
        p.vy = Math.sin(ang) * mag - 45;
        p.size = 2.5 + Math.random() * 3.2;
        p.color = color;
        p.age = 0;
        p.life = 0.35 + Math.random() * 0.3;
      }
    };

    const tileFloatCounts = new Map<string, number>();
    const addFloat = (gx: number, gy: number, text: string, color: string, scale = 1) => {
      const { sx, sy, tileW } = gridToScreen(gx, gy, width, height, gSize);
      const key = `${gx},${gy}`;
      const stackIdx = tileFloatCounts.get(key) ?? 0;
      tileFloatCounts.set(key, stackIdx + 1);
      floatTextsRef.current.push({
        x: sx + (stackIdx % 2 === 0 ? -6 : 6),
        y: sy - Math.max(40, tileW * 1.1) - stackIdx * 18,
        text,
        color,
        age: -stackIdx * 0.06,
        duration: 0.95,
        scale,
      });
      if (floatTextsRef.current.length > 5) {
        floatTextsRef.current = floatTextsRef.current.slice(-5);
      }
    };

    const newCssBurst: CssParticle[] = [];
    const spawnCssBurst = (gx: number, gy: number, color: string, count: number) => {
      const { sx, sy } = gridToScreen(gx, gy, width, height, gSize);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const dist = 20 + Math.random() * 24;
        newCssBurst.push({
          id: `cp_${Date.now()}_${i}_${Math.random()}`,
          x: sx + (Math.random() - 0.5) * 12,
          y: sy - 26 + (Math.random() - 0.5) * 14,
          px: Math.round(Math.cos(angle) * dist),
          py: Math.round(Math.sin(angle) * dist - 12),
          size: 4 + Math.round(Math.random() * 5),
          color,
        });
      }
    };

    const spawnFloorDebris = (gx: number, gy: number, zoneColor: string, accentColor: string, count: number) => {
      const { sx, sy } = gridToScreen(gx, gy, width, height, gSize);
      const pool = particlesRef.current;
      for (let i = 0; i < count; i++) {
        const idx = particleCursorRef.current;
        particleCursorRef.current = (idx + 1) % MAX_PARTICLES;
        const p = pool[idx];
        const ang = Math.random() * Math.PI * 2;
        const mag = 32 + Math.random() * 50;
        p.active = true;
        p.x = sx + (Math.random() - 0.5) * 16;
        p.y = sy - 2 + (Math.random() - 0.5) * 8;
        p.vx = Math.cos(ang) * mag;
        p.vy = Math.sin(ang) * mag * 0.55 - 24;
        p.size = 2 + Math.random() * 2.2;
        p.color = i % 3 === 0 ? accentColor : zoneColor;
        p.age = 0;
        p.life = 0.42 + Math.random() * 0.28;
      }
    };

    const stampTerrainZoneEffect = (
      pos: GridPos,
      element: SpellElement | undefined,
      intensity: number,
      duration: number,
      forceKind?: 'buff' | 'debuff',
    ) => {
      const zone = getTileTerrainKind(pos, stateRef.current.hillTiles, gSize);
      const cfg = getTerrainZoneConfig(zone, stateRef.current.arenaThemeId);
      const aestheticEffect = forceKind ?? cfg.aestheticEffect;
      const existingIdx = tileMarksRef.current.findIndex((m) => m.gx === pos.x && m.gy === pos.y);
      const mark: TileTerrainMark = {
        gx: pos.x,
        gy: pos.y,
        zone,
        aestheticEffect,
        element,
        intensity,
        seed: ((pos.x * 73 + pos.y * 137 + Math.round(Math.random() * 97)) % 997) + 1,
        age: 0,
        duration,
      };
      if (existingIdx >= 0) {
        tileMarksRef.current[existingIdx] = mark;
      } else {
        tileMarksRef.current = [...tileMarksRef.current.slice(-19), mark];
      }
      const elemColor = element ? SPELL_COLORS[element] : cfg.particleColor;
      spawnFloorDebris(pos.x, pos.y, cfg.particleColor, elemColor, intensity > 1.1 ? 14 : 9);
    };

    for (const ev of pendingEvents) {
      if (ev.type === 'ko') {
        floatTextsRef.current = [];
      }
      if (ev.type === 'move' && ev.actorId) {
        const vis = fighterVisRef.current[ev.actorId];
        if (vis) vis.hopOffset = 1;
      } else if (ev.type === 'spell' && ev.from && ev.to) {
        const color = ev.element ? SPELL_COLORS[ev.element] : '#FACC15';
        const pFrom = gridToScreen(ev.from.x, ev.from.y, width, height, gSize);
        const pTo = gridToScreen(ev.to.x, ev.to.y, width, height, gSize);
        projectilesRef.current.push({
          fromX: pFrom.sx,
          fromY: pFrom.sy - 20,
          toX: pTo.sx,
          toY: pTo.sy - 18,
          progress: 0,
          duration: 0.24,
          color,
          label: ev.label,
        });
        if (ev.actorId && fighterVisRef.current[ev.actorId]) {
          fighterVisRef.current[ev.actorId].lunge = 1;
        }
        if (ev.label) {
          addFloat(ev.from.x, ev.from.y, ev.label, color, 0.92);
        }
      } else if (ev.type === 'damage' && ev.to) {
        const color = ev.isCrit ? '#FDE047' : ev.element ? SPELL_COLORS[ev.element] : '#F87171';
        if (ev.targetId && fighterVisRef.current[ev.targetId]) {
          fighterVisRef.current[ev.targetId].hitFlash = 1;
        }
        spawnBurst(ev.to.x, ev.to.y, color, ev.isCrit ? 18 : 10, ev.isCrit ? 155 : 105);
        spawnCssBurst(ev.to.x, ev.to.y, color, ev.isCrit ? 12 : 8);
        if (isMassiveDamageEvent(ev.value, ev.isCrit)) {
          stampTerrainZoneEffect(ev.to, ev.element, ev.isCrit ? 1.3 : 1.0, 9.5);
        }
        addFloat(
          ev.to.x,
          ev.to.y,
          ev.isCrit ? `CRÍTICO -${ev.value}` : `-${ev.value}`,
          color,
          ev.isCrit ? 1.25 : 1,
        );
        if (ev.isCrit) {
          traumaRef.current = Math.min(1, traumaRef.current + 0.45);
          hitstopRef.current = 0.045;
        } else {
          traumaRef.current = Math.min(1, traumaRef.current + 0.16);
        }
      } else if (ev.type === 'heal' && ev.to) {
        spawnBurst(ev.to.x, ev.to.y, '#4ADE80', 10, 75);
        spawnCssBurst(ev.to.x, ev.to.y, '#4ADE80', 9);
        addFloat(ev.to.x, ev.to.y, `+${ev.value} PV`, '#4ADE80', 1);
      } else if (ev.type === 'shield' && ev.to) {
        spawnBurst(ev.to.x, ev.to.y, '#60A5FA', 10, 80);
        addFloat(ev.to.x, ev.to.y, `+${ev.value} Escudo`, '#93C5FD', 1);
      } else if (ev.type === 'status' && ev.to && ev.label) {
        const statusColor = ev.label.includes('Invisible')
          ? '#C4B5FD'
          : ev.label.includes('Invuln')
            ? '#FDE047'
            : ev.label.includes('Esquiva')
              ? '#A7F3D0'
              : '#FDA4AF';
        spawnBurst(ev.to.x, ev.to.y, statusColor, 8, 70);
        addFloat(ev.to.x, ev.to.y, ev.label, statusColor, 0.96);
      } else if (ev.type === 'king_aura' && ev.to) {
        spawnBurst(ev.to.x, ev.to.y, '#FACC15', 7, 65);
        stampTerrainZoneEffect(ev.to, 'fuego', 0.85, 2.8, 'buff');
        addFloat(ev.to.x, ev.to.y, `Colina +${ev.value}`, '#FACC15', 0.9);
      } else if (ev.type === 'entity_spawn' && ev.to) {
        const color = ev.element ? SPELL_COLORS[ev.element] : '#FACC15';
        spawnBurst(ev.to.x, ev.to.y, color, 12, 95);
      } else if (ev.type === 'entity_trigger' && ev.to) {
        const color = ev.element ? SPELL_COLORS[ev.element] : '#FB923C';
        spawnBurst(ev.to.x, ev.to.y, color, 14, 125);
        if (ev.value) {
          if (isMassiveDamageEvent(ev.value, ev.isCrit)) {
            stampTerrainZoneEffect(ev.to, ev.element, 1.05, 8.5);
          }
          addFloat(ev.to.x, ev.to.y, `-${ev.value}`, color, 1.05);
        }
      } else if (ev.type === 'ko' && ev.to) {
        spawnBurst(ev.to.x, ev.to.y, '#F87171', 26, 180);
        stampTerrainZoneEffect(ev.to, ev.element, 1.4, 10);
        traumaRef.current = 0.8;
        hitstopRef.current = 0.065;
      } else if (ev.type === 'streak_reward') {
        const k = stateRef.current.king;
        if (k) {
          spawnBurst(k.pos.x, k.pos.y, '#FACC15', 30, 190);
          addFloat(k.pos.x, k.pos.y, '¡RACHA 10!', '#FACC15', 1.35);
        }
      }
    }

    if (newCssBurst.length > 0) {
      const ids = new Set(newCssBurst.map((p) => p.id));
      setCssParticles((prev) => [...prev.slice(-36), ...newCssBurst]);
      window.setTimeout(() => {
        setCssParticles((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 650);
    }

    onEventsConsumed();
  }, [pendingEvents, onEventsConsumed]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let resizeRafId = 0;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(280, Math.floor(rect.width));
      const h = Math.max(280, Math.floor(rect.height));
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        forceRedrawRef.current = true;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastSizeRef.current = { width: w, height: h };
    };

    resize();
    const ro = new ResizeObserver(() => {
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        resizeRafId = 0;
        resize();
      });
    });
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let drawnWhilePaused = false;
    const textureCache = new Map<ArenaThemeId, ArenaTextureSet>();
    const getTextures = (theme: ArenaThemeDef): ArenaTextureSet => {
      let cached = textureCache.get(theme.id);
      if (!cached) {
        cached = createArenaTextureSet(ctx, theme);
        textureCache.set(theme.id, cached);
      }
      return cached;
    };

    const bgCacheCanvas = document.createElement('canvas');
    const bgCacheCtx = bgCacheCanvas.getContext('2d');
    let bgCacheKey = '';

    const boardCacheCanvas = document.createElement('canvas');
    const boardCacheCtx = boardCacheCanvas.getContext('2d');
    let boardCacheKey = '';

    const backdropImageCache = new Map<string, HTMLImageElement>();
    const failedBackdropUrls = new Set<string>();
    const getBackdropImage = (url?: string): HTMLImageElement | null => {
      if (!url || failedBackdropUrls.has(url)) return null;
      const existing = backdropImageCache.get(url);
      if (existing) {
        return existing.complete && existing.naturalWidth > 0 ? existing : null;
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        bgCacheKey = '';
        forceRedrawRef.current = true;
      };
      img.onerror = () => {
        failedBackdropUrls.add(url);
      };
      img.src = resolveAssetUrl(url);
      backdropImageCache.set(url, img);
      return img.complete && img.naturalWidth > 0 ? img : null;
    };

    const drawBackdropCoverImage = (
      targetCtx: CanvasRenderingContext2D,
      img: HTMLImageElement,
      width: number,
      height: number,
      alpha: number,
    ) => {
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      if (iw <= 0 || ih <= 0) return;
      const scale = Math.max(width / iw, height / ih);
      const drawW = iw * scale;
      const drawH = ih * scale;
      const dx = (width - drawW) * 0.5;
      const dy = (height - drawH) * 0.5;
      targetCtx.save();
      targetCtx.globalAlpha = alpha;
      targetCtx.drawImage(img, dx, dy, drawW, drawH);
      targetCtx.restore();
    };

    const drawFourPointStar = (
      x: number,
      y: number,
      outerR: number,
      color: string,
      alpha: number,
      strokeColor?: string,
    ) => {
      const innerR = outerR * 0.34;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? outerR : innerR;
        const px = x + Math.cos(ang) * r;
        const py = y + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      if (strokeColor) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawCosmicPandaFace = (cx: number, cy: number, r: number, tilt: number, sparklePhase: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      // Soft starlight aura behind panda face
      const aura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.9);
      aura.addColorStop(0, 'rgba(167, 139, 250, 0.28)');
      aura.addColorStop(0.6, 'rgba(99, 102, 241, 0.1)');
      aura.addColorStop(1, 'rgba(99, 102, 241, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Fluffy ears
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * r * 0.68, -r * 0.64, r * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = '#181B2C';
        ctx.fill();
        ctx.strokeStyle = 'rgba(165, 180, 252, 0.72)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Round creamy panda face
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.88, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Panda eye patches
      for (const sx of [-1, 1]) {
        ctx.save();
        ctx.translate(sx * r * 0.38, -r * 0.08);
        ctx.rotate(sx * 0.28);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.24, r * 0.31, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#181B2C';
        ctx.fill();
        ctx.restore();

        // Starry eyes + catchlight
        ctx.beginPath();
        ctx.arc(sx * r * 0.36, -r * 0.09, r * 0.095, 0, Math.PI * 2);
        ctx.fillStyle = '#E0E7FF';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sx * r * 0.39, -r * 0.13, r * 0.04, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        // Rosy cheeks
        ctx.beginPath();
        ctx.ellipse(sx * r * 0.62, r * 0.22, r * 0.16, r * 0.095, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 114, 182, 0.55)';
        ctx.fill();
      }

      // Nose
      ctx.beginPath();
      ctx.ellipse(0, r * 0.15, r * 0.14, r * 0.095, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#181B2C';
      ctx.fill();

      // Cute happy smile
      ctx.strokeStyle = '#181B2C';
      ctx.lineWidth = Math.max(1.1, r * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, r * 0.34);
      ctx.quadraticCurveTo(-r * 0.1, r * 0.46, 0, r * 0.33);
      ctx.quadraticCurveTo(r * 0.1, r * 0.46, r * 0.22, r * 0.34);
      ctx.stroke();

      // Tiny star beside panda ear
      const starPulse = 0.72 + Math.sin(sparklePhase * 3.1) * 0.28;
      drawFourPointStar(r * 1.15, -r * 0.78, r * 0.34 * starPulse, '#FDE047', 0.92);
      drawFourPointStar(-r * 1.18, r * 0.55, r * 0.22 * (1.2 - starPulse * 0.3), '#C4B5FD', 0.85);

      ctx.restore();
    };

    const drawCosmicBackdropAndPandas = (
      theme: ArenaThemeDef,
      width: number,
      height: number,
      boardLeft: number,
      boardTop: number,
      boardSize: number,
      nowSec: number,
      isStreamOverlay: boolean,
    ) => {
      const side = Math.min(width, height);

      if (!isStreamOverlay && theme.motif === 'space') {
        // Twinkling cosmos stars across sky
        for (let i = 0; i < 34; i++) {
          const sx = width * (0.04 + ((i * 197) % 92) * 0.01);
          const sy = height * (0.04 + ((i * 271) % 92) * 0.01);
          const twinkle = 0.32 + 0.65 * (0.5 + 0.5 * Math.sin(nowSec * (1.4 + (i % 4) * 0.5) + i * 1.7));
          if (i % 6 === 0) {
            drawFourPointStar(sx, sy, 4.5 + (i % 3) * 1.6, i % 12 === 0 ? '#FDE047' : '#E0E7FF', twinkle);
          } else {
            ctx.fillStyle = i % 3 === 0 ? '#C4B5FD' : '#E0E7FF';
            ctx.globalAlpha = twinkle;
            ctx.beginPath();
            ctx.arc(sx, sy, i % 4 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }

        // Distant ringed nebula planet in bottom-right sky corner
        const px = width * 0.9;
        const py = height * 0.16;
        const pGlow = ctx.createRadialGradient(px, py, 4, px, py, side * 0.09);
        pGlow.addColorStop(0, 'rgba(139, 92, 246, 0.34)');
        pGlow.addColorStop(1, 'rgba(139, 92, 246, 0)');
        ctx.fillStyle = pGlow;
        ctx.beginPath();
        ctx.arc(px, py, side * 0.09, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(px, py, side * 0.026, 0, Math.PI * 2);
        ctx.fillStyle = '#4C1D95';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(px, py, side * 0.05, side * 0.013, -0.35, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.62)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (theme.motif === 'space' || isStreamOverlay) {
        // Perimeter stars around square OBS board with subtle dark rim so they shine on any background
        const starSpots = [
          [boardLeft * 0.45, boardTop + boardSize * 0.16, 6.2, '#FACC15'],
          [boardLeft * 0.55, boardTop + boardSize * 0.82, 5.4, '#818CF8'],
          [boardLeft + boardSize + (width - boardLeft - boardSize) * 0.55, boardTop + boardSize * 0.18, 5.8, '#FDE047'],
          [boardLeft + boardSize + (width - boardLeft - boardSize) * 0.48, boardTop + boardSize * 0.84, 5.4, '#A78BFA'],
          [boardLeft + boardSize * 0.22, boardTop * 0.58, 4.8, '#FACC15'],
          [boardLeft + boardSize * 0.78, boardTop + boardSize + (height - boardTop - boardSize) * 0.55, 5.0, '#818CF8'],
        ] as const;
        starSpots.forEach(([sx, sy, sr, col], idx) => {
          const twinkle = 0.72 + 0.28 * Math.sin(nowSec * 2.1 + idx * 1.4);
          drawFourPointStar(
            sx,
            sy + Math.sin(nowSec * 1.2 + idx) * 2.5,
            sr,
            col,
            twinkle,
            'rgba(15, 20, 42, 0.75)',
          );
        });
      }

      // Cute floating Panda faces beside stars (shown in cosmic space theme & OBS square overlay!)
      if (theme.motif === 'space' || isStreamOverlay) {
        const pandaR = Math.max(11, Math.min(22, side * 0.029));
        const leftMarginX = Math.max(pandaR + 6, boardLeft * 0.5);
        const rightMarginX = Math.min(width - pandaR - 6, boardLeft + boardSize + (width - boardLeft - boardSize) * 0.5);

        const floatA = Math.sin(nowSec * 1.55) * 4.5;
        const floatB = Math.cos(nowSec * 1.35 + 1.2) * 4.5;

        drawCosmicPandaFace(
          leftMarginX,
          boardTop + boardSize * 0.5 + floatA,
          pandaR,
          Math.sin(nowSec * 0.9) * 0.08 - 0.08,
          nowSec,
        );

        drawCosmicPandaFace(
          rightMarginX,
          boardTop + boardSize * 0.4 + floatB,
          pandaR * 0.92,
          Math.cos(nowSec * 0.85) * 0.08 + 0.08,
          nowSec + 1.8,
        );
      }
    };

    const drawBackdropMotif = (targetCtx: CanvasRenderingContext2D, theme: ArenaThemeDef, width: number, height: number) => {
      if (theme.motif === 'beach' || theme.motif === 'ocean') {
        targetCtx.strokeStyle = theme.motif === 'beach' ? 'rgba(165, 243, 252, 0.22)' : 'rgba(45, 212, 191, 0.18)';
        targetCtx.lineWidth = 2;
        targetCtx.beginPath();
        targetCtx.ellipse(width * 0.5, height * 0.54, width * 0.44, height * 0.44, 0, 0, Math.PI * 2);
        targetCtx.stroke();
      } else if (theme.motif === 'clockwork') {
        targetCtx.save();
        targetCtx.strokeStyle = 'rgba(245, 158, 11, 0.16)';
        targetCtx.lineWidth = 2;
        for (const [cx, cy, r] of [
          [width * 0.1, height * 0.2, 36],
          [width * 0.9, height * 0.82, 44],
        ] as const) {
          targetCtx.beginPath();
          targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
          targetCtx.stroke();
        }
        targetCtx.restore();
      } else if (theme.motif === 'magma') {
        const lavaGlow = targetCtx.createRadialGradient(width * 0.5, height * 0.92, 20, width * 0.5, height * 0.92, width * 0.48);
        lavaGlow.addColorStop(0, 'rgba(239, 68, 68, 0.26)');
        lavaGlow.addColorStop(1, 'rgba(239, 68, 68, 0)');
        targetCtx.fillStyle = lavaGlow;
        targetCtx.fillRect(0, height * 0.35, width, height * 0.65);
      } else if (theme.motif === 'marble' || theme.motif === 'gold') {
        const sunGlow = targetCtx.createRadialGradient(width * 0.5, height * 0.08, 10, width * 0.5, height * 0.08, width * 0.48);
        sunGlow.addColorStop(0, theme.motif === 'gold' ? 'rgba(253, 224, 71, 0.16)' : 'rgba(186, 230, 253, 0.15)');
        sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        targetCtx.fillStyle = sunGlow;
        targetCtx.fillRect(0, 0, width, height * 0.7);
      }
    };

    const drawSquareTile = (
      targetCtx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      tw: number,
      depth: number,
      topFill: string,
      pattern: CanvasPattern | null,
      patOffX: number,
      patOffY: number,
      tintOverlay: string,
      strokeColor: string,
      frontLipColor: string,
    ) => {
      const left = cx - tw * 0.5;
      const top = cy - tw * 0.5;

      // Extruded 2.5D front bevel below tile
      if (depth > 0) {
        targetCtx.fillStyle = frontLipColor;
        targetCtx.fillRect(left, top + tw, tw, depth);
      }

      // Square top surface with clipped texture & subtle tint
      targetCtx.save();
      targetCtx.beginPath();
      targetCtx.rect(left, top, tw, tw);
      targetCtx.clip();
      targetCtx.fillStyle = topFill;
      targetCtx.fillRect(left, top, tw, tw);
      if (pattern) {
        targetCtx.save();
        targetCtx.translate(patOffX, patOffY);
        targetCtx.fillStyle = pattern;
        targetCtx.fillRect(left - patOffX, top - patOffY, tw + 2, tw + 2);
        targetCtx.restore();
      }
      if (tintOverlay) {
        targetCtx.fillStyle = tintOverlay;
        targetCtx.fillRect(left, top, tw, tw);
      }
      targetCtx.restore();

      targetCtx.strokeStyle = strokeColor;
      targetCtx.lineWidth = 1;
      targetCtx.strokeRect(left + 0.5, top + 0.5, tw - 1, tw - 1);
    };

    const drawPillar = (cx: number, cy: number, tw: number, theme: ArenaThemeDef, textures: ArenaTextureSet) => {
      const pw = tw * 0.72;
      const ph = tw * 0.52;
      const frontH = tw * 0.42;
      const left = cx - pw * 0.5;
      const topCapY = cy + tw * 0.34 - frontH - ph;

      // Ground contact shadow
      ctx.beginPath();
      ctx.ellipse(cx, cy + tw * 0.24, pw * 0.54, tw * 0.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(6, 8, 18, 0.48)';
      ctx.fill();

      // Front pillar body (left lit half + right shaded half)
      ctx.fillStyle = theme.pillar.left;
      ctx.fillRect(left, topCapY + ph, pw * 0.55, frontH);
      if (textures.innerTile) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, topCapY + ph, pw, frontH);
        ctx.clip();
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = textures.innerTile;
        ctx.fillRect(left, topCapY + ph, pw, frontH);
        ctx.restore();
      }
      ctx.fillStyle = theme.pillar.right;
      ctx.fillRect(left + pw * 0.55, topCapY + ph, pw * 0.45, frontH);

      // Glowing rune trim across pillar crown
      ctx.strokeStyle = theme.pillar.trim;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(left + 2, topCapY + ph + 5);
      ctx.lineTo(left + pw - 2, topCapY + ph + 5);
      ctx.stroke();

      // Top square cap
      ctx.fillStyle = theme.pillar.top;
      ctx.fillRect(left, topCapY, pw, ph);
      ctx.strokeStyle = theme.pillar.trim;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(left + 0.5, topCapY + 0.5, pw - 1, ph - 1);
      ctx.strokeRect(left + pw * 0.2, topCapY + ph * 0.2, pw * 0.6, ph * 0.6);
    };

    const drawSummonEntity = (
      ent: BoardEntity,
      isHill: boolean,
      hasSameTileFighter: boolean,
      enemyPos: GridPos | null,
      width: number,
      height: number,
      gSize: number,
      nowSec: number,
    ) => {
      const { sx, sy, tileW } = gridToScreen(ent.pos.x, ent.pos.y, width, height, gSize);
      const liftY = isHill ? -6 : 0;
      const offsetX = hasSameTileFighter ? (ent.ownerTeam === 'king' ? -tileW * 0.22 : tileW * 0.22) : 0;
      const offsetY = hasSameTileFighter ? tileW * 0.14 : 0;
      const drawX = sx + offsetX;
      const drawY = sy + liftY + offsetY;
      const bob = Math.sin(nowSec * 4.4 + ent.pos.x * 1.3 + ent.pos.y) * 2;

      const teamColor = ent.ownerTeam === 'king' ? '#FACC15' : '#38BDF8';
      const ringSize = tileW * 0.68;
      ctx.fillStyle = ent.ownerTeam === 'king' ? 'rgba(250, 204, 21, 0.16)' : 'rgba(56, 189, 248, 0.16)';
      ctx.fillRect(drawX - ringSize * 0.5, drawY - ringSize * 0.5, ringSize, ringSize);
      ctx.strokeStyle = teamColor;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(drawX - ringSize * 0.5, drawY - ringSize * 0.5, ringSize, ringSize);

      ctx.beginPath();
      ctx.ellipse(drawX, drawY + tileW * 0.16, tileW * 0.2, tileW * 0.11, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.fill();

      const facing: 1 | -1 = enemyPos && enemyPos.x < ent.pos.x ? -1 : 1;
      const summonSprite = getSummonSpriteCanvas(facing) ?? getSummonSpriteCanvas(0);
      const targetH = Math.max(28, tileW * 0.85);

      if (summonSprite && summonSprite.width > 0 && summonSprite.height > 0) {
        const targetW = (summonSprite.width / summonSprite.height) * targetH;
        ctx.drawImage(summonSprite, drawX - targetW * 0.5, drawY - targetH + tileW * 0.18 + bob, targetW, targetH);
      } else {
        ctx.beginPath();
        ctx.arc(drawX, drawY - 10 + bob, tileW * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = SPELL_COLORS[ent.element];
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(8, 12, 16, 0.9)';
      ctx.strokeText(ent.name, drawX, drawY - targetH + 4 + bob);
      ctx.fillStyle = ent.ownerTeam === 'king' ? '#FDE68A' : '#BAE6FD';
      ctx.fillText(ent.name, drawX, drawY - targetH + 4 + bob);
    };

    const drawTileZoneEffect = (
      mark: TileTerrainMark,
      sx: number,
      sy: number,
      tileW: number,
      nowSec: number,
      themeId: ArenaThemeId,
    ) => {
      const fade = Math.max(0, Math.min(1, 1 - mark.age / mark.duration));
      if (fade <= 0.02) return;
      const cfg = getTerrainZoneConfig(mark.zone, themeId);
      const elemTint = mark.element ? SPELL_COLORS[mark.element] : cfg.particleColor;

      ctx.save();
      ctx.globalAlpha = fade;

      if (mark.aestheticEffect === 'buff' || mark.zone === 'hill') {
        const pulse = 0.65 + Math.sin(nowSec * 6 + mark.seed) * 0.35;
        const box = tileW * 0.78;
        ctx.fillStyle = cfg.glowColor;
        ctx.fillRect(sx - box * 0.5, sy - box * 0.5, box, box);
        ctx.strokeStyle = cfg.crackColor;
        ctx.lineWidth = 1.3 + 0.4 * pulse;
        ctx.strokeRect(sx - box * 0.5, sy - box * 0.5, box, box);
      } else if (mark.zone === 'stone') {
        const box = tileW * 0.72;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(sx - box * 0.5, sy - box * 0.5, box, box);
        const branches = mark.intensity > 1.1 ? 6 : 4;
        for (let i = 0; i < branches; i++) {
          const baseAng = ((Math.PI * 2 * i) / branches) + ((mark.seed % 11) * 0.15);
          const len = tileW * (0.24 + ((mark.seed + i * 7) % 5) * 0.032);
          const midAng = baseAng + (i % 2 === 0 ? 0.22 : -0.22);
          const mx = sx + Math.cos(midAng) * (len * 0.52);
          const my = sy + Math.sin(midAng) * (len * 0.52);
          const ex = sx + Math.cos(baseAng) * len;
          const ey = sy + Math.sin(baseAng) * len;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(mx, my);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = cfg.crackColor;
          ctx.lineWidth = mark.intensity > 1.1 ? 2 : 1.4;
          ctx.stroke();
        }
        ctx.fillStyle = elemTint;
        for (let c = 0; c < 4; c++) {
          const ca = ((mark.seed + c * 29) % 100) * 0.0628;
          const cr = tileW * (0.14 + (c % 2) * 0.09);
          ctx.fillRect(sx + Math.cos(ca) * cr, sy + Math.sin(ca) * cr, 2, 2);
        }
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, tileW * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16, 14, 34, 0.52)';
        ctx.fill();
        ctx.strokeStyle = cfg.crackColor;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      ctx.restore();
    };

    const syncFighterVis = (c: Combatant, dt: number): VisualFighterState => {
      let vis = fighterVisRef.current[c.id];
      if (!vis) {
        vis = {
          renderX: c.pos.x,
          renderY: c.pos.y,
          hitFlash: 0,
          lunge: 0,
          hopOffset: 0,
          koFade: 1,
        };
        fighterVisRef.current[c.id] = vis;
      }
      const speed = 10 * dt;
      vis.renderX += (c.pos.x - vis.renderX) * Math.min(1, speed);
      vis.renderY += (c.pos.y - vis.renderY) * Math.min(1, speed);
      vis.hitFlash = Math.max(0, vis.hitFlash - dt * 4.5);
      vis.lunge = Math.max(0, vis.lunge - dt * 5);
      vis.hopOffset = Math.max(0, vis.hopOffset - dt * 4.5);
      return vis;
    };

    const drawCombatant = (
      c: Combatant,
      vis: VisualFighterState,
      isActiveTurn: boolean,
      isHill: boolean,
      width: number,
      height: number,
      gSize: number,
      nowSec: number,
    ) => {
      const { sx, sy, tileW } = gridToScreen(vis.renderX, vis.renderY, width, height, gSize);
      const liftY = isHill ? -6 : 0;
      const hopArc = Math.sin(vis.hopOffset * Math.PI) * 12;
      const lunging = Math.sin(vis.lunge * Math.PI) * 5 * c.facing;
      const baseX = sx + lunging;
      const baseY = sy + liftY + tileW * 0.16 - hopArc;

      // Active turn square tactical highlight
      if (isActiveTurn) {
        const pulse = 0.84 + Math.sin(nowSec * 5) * 0.06;
        const box = tileW * pulse;
        ctx.strokeStyle = c.team === 'king' ? '#FACC15' : '#38BDF8';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(sx - box * 0.5, sy + liftY - box * 0.5, box, box);
      }

      // Ground contact shadow
      ctx.beginPath();
      ctx.ellipse(sx, sy + liftY + tileW * 0.2, tileW * 0.3, tileW * 0.15, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
      ctx.fill();

      // Standing sprite
      const sprite = getClassSpriteCanvas(c.classId, c.gender);
      const cls = CLASS_BY_ID[c.classId];
      const spriteH = Math.max(46, tileW * 1.32);
      const bob = Math.sin(nowSec * 3.2 + (c.team === 'king' ? 0 : 2)) * 1.4;

      if (sprite && sprite.width > 0 && sprite.height > 0) {
        const spriteW = (sprite.width / sprite.height) * spriteH;
        ctx.save();
        if (c.invisibleTurns > 0) {
          ctx.globalAlpha = 0.34;
        }
        ctx.translate(baseX, baseY + bob);
        const naturalDir = c.gender === 'male' ? 1 : -1;
        const scaleX = c.facing === naturalDir ? 1 : -1;
        ctx.scale(scaleX, 1);
        ctx.drawImage(sprite, -spriteW * 0.5, -spriteH, spriteW, spriteH);

        if (vis.hitFlash > 0.05) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = `rgba(255, 255, 255, ${vis.hitFlash * 0.72})`;
          ctx.fillRect(-spriteW * 0.5, -spriteH, spriteW, spriteH);
        }
        ctx.restore();
      } else {
        ctx.save();
        if (c.invisibleTurns > 0) {
          ctx.globalAlpha = 0.38;
        }
        ctx.beginPath();
        ctx.arc(baseX, baseY - spriteH * 0.45, tileW * 0.26, 0, Math.PI * 2);
        ctx.fillStyle = cls.accentColor;
        ctx.fill();
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // Feca invulnerability dome
      if (c.invulnMeleeTurns > 0 || c.invulnRangedTurns > 0) {
        ctx.save();
        const domeColor = c.invulnMeleeTurns > 0 ? 'rgba(250, 204, 21, 0.72)' : 'rgba(56, 189, 248, 0.75)';
        ctx.strokeStyle = domeColor;
        ctx.lineWidth = 2;
        ctx.setLineDash(c.invulnRangedTurns > 0 ? [5, 3] : []);
        ctx.beginPath();
        ctx.ellipse(baseX, baseY - spriteH * 0.45 + bob, tileW * 0.44, spriteH * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // King's Crown
      if (c.team === 'king') {
        const crownY = baseY - spriteH - 10 + bob;
        ctx.save();
        ctx.translate(baseX, crownY);
        ctx.fillStyle = c.titleUnlocked ? '#FDE047' : '#FACC15';
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-9, 4);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-4, 0);
        ctx.lineTo(0, -7);
        ctx.lineTo(4, 0);
        ctx.lineTo(10, -4);
        ctx.lineTo(9, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Overhead nameplate & HP/Shield bar
      const barW = Math.max(52, Math.min(68, tileW * 1.28));
      const barH = 5.5;
      const barX = baseX - barW * 0.5;
      const barY = baseY - spriteH - (c.team === 'king' ? 24 : 13) + bob;

      ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 10, 20, 0.92)';
      const tag = `${c.username} · ${cls.name}`;
      ctx.strokeText(tag, baseX, barY - 4);
      ctx.fillStyle = c.team === 'king' ? '#FDE68A' : '#E2E8F0';
      ctx.fillText(tag, baseX, barY - 4);

      ctx.fillStyle = 'rgba(12, 16, 32, 0.92)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
      const hpRatio = Math.max(0, Math.min(1, c.hp / c.maxHp));
      ctx.fillStyle = c.team === 'king' ? '#F59E0B' : '#EF4444';
      ctx.fillRect(barX, barY, barW * hpRatio, barH);

      if (c.shield > 0) {
        const shieldMax = c.classId === 'feca' || c.classId === 'zobal' ? 1600 : 1000;
        const shRatio = Math.min(1, c.shield / shieldMax);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(barX, barY + barH + 1, barW * shRatio, 2.5);
      }

      const activeTags: string[] = [];
      if (c.invisibleTurns > 0) activeTags.push('Invisible');
      if (c.invulnMeleeTurns > 0) activeTags.push('Inv.CaC');
      if (c.invulnRangedTurns > 0) activeTags.push('Inv.Dist');
      if (c.nextApPenalty > 0) activeTags.push(`-${c.nextApPenalty}PA`);
      if (c.nextMpPenalty > 0) activeTags.push(`-${c.nextMpPenalty}PM`);
      if (c.rangePenalty > 0) activeTags.push(`-${c.rangePenalty}Alc`);
      if (activeTags.length > 0) {
        const statusLine = activeTags.slice(0, 2).join(' · ');
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(10, 12, 22, 0.95)';
        const statusY = barY + barH + (c.shield > 0 ? 11 : 9);
        ctx.strokeText(statusLine, baseX, statusY);
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(statusLine, baseX, statusY);
      }
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      const nowSec = now / 1000;

      const hasTransientFx =
        projectilesRef.current.length > 0 ||
        floatTextsRef.current.length > 0 ||
        traumaRef.current > 0.01 ||
        particlesRef.current.some((p) => p.active);

      if (pausedRef.current && !hasTransientFx && drawnWhilePaused && !forceRedrawRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      forceRedrawRef.current = false;
      drawnWhilePaused = pausedRef.current && !hasTransientFx;

      const { width, height } = lastSizeRef.current;
      const state = stateRef.current;
      const gSize = state.gridSize;
      const theme = ARENA_THEME_BY_ID[state.arenaThemeId] ?? ARENA_THEME_BY_ID.espacio;
      const textures = getTextures(theme);
      const { boardSize, tileSize, boardLeft, boardTop } = getBoardMetrics(width, height, gSize);

      if (hitstopRef.current > 0) {
        hitstopRef.current = Math.max(0, hitstopRef.current - dt);
      }
      const simDt = hitstopRef.current > 0 || pausedRef.current ? 0 : dt;
      traumaRef.current = Math.max(0, traumaRef.current - dt * 1.9);

      if (!pausedRef.current && tileMarksRef.current.length > 0) {
        const nextMarks: TileTerrainMark[] = [];
        for (const m of tileMarksRef.current) {
          m.age += dt;
          if (m.age < m.duration) {
            nextMarks.push(m);
          }
        }
        tileMarksRef.current = nextMarks;
      }

      const shakeMag = traumaRef.current * traumaRef.current * 8;
      const shakeX = (Math.random() - 0.5) * 2 * shakeMag;
      const shakeY = (Math.random() - 0.5) * 2 * shakeMag;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ctx.clearRect(0, 0, width, height);

      if (!streamModeRef.current) {
        const bgImg = getBackdropImage(theme.backdropImageUrl);
        const nextBgKey = `${width}x${height}:${dpr}:${theme.id}:${bgImg ? 1 : 0}`;
        if (bgCacheCtx && bgCacheKey !== nextBgKey) {
          bgCacheCanvas.width = Math.round(width * dpr);
          bgCacheCanvas.height = Math.round(height * dpr);
          bgCacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          bgCacheCtx.clearRect(0, 0, width, height);
          bgCacheCtx.fillStyle = textures.backdrop ?? theme.backdropBase;
          bgCacheCtx.fillRect(0, 0, width, height);

          if (bgImg) {
            drawBackdropCoverImage(bgCacheCtx, bgImg, width, height, theme.id === 'bonta' ? 0.72 : 0.88);
          }

          const vignette = bgCacheCtx.createRadialGradient(
            width * 0.5,
            height * 0.5,
            Math.min(width, height) * 0.16,
            width * 0.5,
            height * 0.5,
            Math.max(width, height) * 0.72,
          );
          vignette.addColorStop(
            0,
            bgImg ? (theme.id === 'bonta' ? 'rgba(12, 20, 32, 0.34)' : 'rgba(8, 12, 24, 0.22)') : theme.vignetteCenter,
          );
          vignette.addColorStop(0.68, bgImg ? 'rgba(8, 10, 22, 0.45)' : 'rgba(10, 12, 24, 0.4)');
          vignette.addColorStop(1, theme.vignetteEdge);
          bgCacheCtx.fillStyle = vignette;
          bgCacheCtx.fillRect(0, 0, width, height);

          if (!bgImg) {
            drawBackdropMotif(bgCacheCtx, theme, width, height);
          }
          bgCacheKey = nextBgKey;
        }
        if (bgCacheCanvas.width > 0) {
          ctx.drawImage(bgCacheCanvas, 0, 0, width, height);
        }
      }

      // Cosmic stars & cute floating Panda faces beside stars around the square board
      drawCosmicBackdropAndPandas(theme, width, height, boardLeft, boardTop, boardSize, nowSec, streamModeRef.current);

      ctx.save();
      ctx.translate(shakeX, shakeY);

      // 1. Render static 11x11 square 2.5D board once into offscreen cache (1 drawImage per frame!)
      const nextBoardKey = `${width}x${height}:${dpr}:${theme.id}:${gSize}`;
      if (boardCacheCtx && boardCacheKey !== nextBoardKey) {
        boardCacheCanvas.width = Math.round(width * dpr);
        boardCacheCanvas.height = Math.round(height * dpr);
        boardCacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        boardCacheCtx.clearRect(0, 0, width, height);

        // Grounded dark cosmic frame & drop shadow around the 1:1 square board
        boardCacheCtx.fillStyle = 'rgba(5, 6, 16, 0.72)';
        boardCacheCtx.fillRect(boardLeft - 5, boardTop - 4, boardSize + 10, boardSize + 14);
        boardCacheCtx.strokeStyle = theme.hillTile.stroke;
        boardCacheCtx.globalAlpha = 0.42;
        boardCacheCtx.lineWidth = 1.5;
        boardCacheCtx.strokeRect(boardLeft - 4, boardTop - 3, boardSize + 8, boardSize + 11);
        boardCacheCtx.globalAlpha = 1;

        for (let gy = 0; gy < gSize; gy++) {
          for (let gx = 0; gx < gSize; gx++) {
            const pos: GridPos = { x: gx, y: gy };
            const { sx, sy } = gridToScreen(gx, gy, width, height, gSize);
            const terrain = getTileTerrainKind(pos, state.hillTiles, gSize);
            const isCenter = gx === 5 && gy === 5;
            const checker = (gx + gy) % 2 === 0;
            const patOffX = (gx * 29 + gy * 13) % 96;
            const patOffY = (gx * 17 + gy * 31) % 96;

            if (terrain === 'hill') {
              drawSquareTile(
                boardCacheCtx,
                sx,
                sy - 6,
                tileSize,
                10,
                isCenter ? theme.hillTile.centerBase : theme.hillTile.base,
                textures.hillTile,
                patOffX,
                patOffY,
                isCenter ? 'rgba(255, 255, 255, 0.12)' : checker ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.16)',
                theme.hillTile.stroke,
                theme.hillTile.leftSide,
              );
              const inner = tileSize * 0.74;
              boardCacheCtx.strokeStyle = theme.hillTile.bevel;
              boardCacheCtx.lineWidth = 1;
              boardCacheCtx.strokeRect(sx - inner * 0.5, sy - 6 - inner * 0.5, inner, inner);

              if (isCenter) {
                const innerR = tileSize * 0.24 * 0.34;
                const outerR = tileSize * 0.24;
                boardCacheCtx.save();
                boardCacheCtx.globalAlpha = 0.92;
                boardCacheCtx.fillStyle = theme.hillTile.rune;
                boardCacheCtx.beginPath();
                for (let i = 0; i < 8; i++) {
                  const ang = (i * Math.PI) / 4;
                  const r = i % 2 === 0 ? outerR : innerR;
                  const px = sx + Math.cos(ang) * r;
                  const py = sy - 6 + Math.sin(ang) * r;
                  if (i === 0) boardCacheCtx.moveTo(px, py);
                  else boardCacheCtx.lineTo(px, py);
                }
                boardCacheCtx.closePath();
                boardCacheCtx.fill();
                boardCacheCtx.restore();
              }
            } else if (terrain === 'stone') {
              drawSquareTile(
                boardCacheCtx,
                sx,
                sy,
                tileSize,
                5,
                checker ? theme.innerTile.base : theme.innerTile.alt,
                textures.innerTile,
                patOffX,
                patOffY,
                checker ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.15)',
                theme.innerTile.stroke,
                theme.innerTile.leftSide,
              );
              const hash = (gx * 31 + gy * 17) % 7;
              if (hash === 0 || hash === 3) {
                boardCacheCtx.beginPath();
                boardCacheCtx.moveTo(sx - tileSize * 0.22, sy - tileSize * 0.1);
                boardCacheCtx.lineTo(sx + tileSize * 0.06, sy + tileSize * 0.12);
                boardCacheCtx.lineTo(sx + tileSize * 0.2, sy + tileSize * 0.02);
                boardCacheCtx.strokeStyle = theme.innerTile.crack;
                boardCacheCtx.lineWidth = 1;
                boardCacheCtx.stroke();
              }
            } else {
              drawSquareTile(
                boardCacheCtx,
                sx,
                sy + 1,
                tileSize,
                4,
                checker ? theme.outerTile.base : theme.outerTile.alt,
                textures.outerTile,
                patOffX,
                patOffY,
                checker ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.14)',
                theme.outerTile.stroke,
                theme.outerTile.leftSide,
              );
              const hash = (gx * 29 + gy * 19) % 5;
              if (hash === 4) {
                boardCacheCtx.fillStyle = theme.outerTile.speckB;
                boardCacheCtx.beginPath();
                boardCacheCtx.arc(sx + tileSize * 0.14, sy + 1, 1.8, 0, Math.PI * 2);
                boardCacheCtx.fill();
              }
            }
          }
        }
        boardCacheKey = nextBoardKey;
      }

      if (boardCacheCanvas.width > 0) {
        ctx.drawImage(boardCacheCanvas, 0, 0, width, height);
      }

      // Dynamic tile overlays (corner starlight beacons, impact marks & active glyphs/traps/portals)
      for (const [cx, cy] of [
        [0, 0],
        [gSize - 1, 0],
        [0, gSize - 1],
        [gSize - 1, gSize - 1],
      ] as const) {
        const { sx, sy } = gridToScreen(cx, cy, width, height, gSize);
        const flicker = 0.8 + Math.sin(nowSec * 6 + cx + cy) * 0.2;
        ctx.beginPath();
        ctx.arc(sx, sy, tileSize * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${theme.brazierGlow}, ${(0.22 * flicker).toFixed(3)})`;
        ctx.fill();
        drawFourPointStar(sx, sy, tileSize * 0.17 * flicker, theme.brazierCore, 0.95);
      }

      for (const mark of tileMarksRef.current) {
        const { sx, sy } = gridToScreen(mark.gx, mark.gy, width, height, gSize);
        const yOff = mark.zone === 'hill' ? -6 : mark.zone === 'grass' ? 1 : 0;
        drawTileZoneEffect(mark, sx, sy + yOff, tileSize, nowSec, state.arenaThemeId);
      }

      for (const ent of state.entities) {
        if (ent.kind === 'glyph' || ent.kind === 'trap' || ent.kind === 'portal') {
          const { sx, sy } = gridToScreen(ent.pos.x, ent.pos.y, width, height, gSize);
          const terrain = getTileTerrainKind(ent.pos, state.hillTiles, gSize);
          const yOff = terrain === 'hill' ? -6 : terrain === 'grass' ? 1 : 0;
          const eColor = SPELL_COLORS[ent.element];
          const pulse = 0.78 + Math.sin(nowSec * 5) * 0.12;
          if (ent.kind === 'glyph' || ent.kind === 'trap') {
            const sz = tileSize * pulse;
            ctx.fillStyle = `${eColor}33`;
            ctx.fillRect(sx - sz * 0.5, sy + yOff - sz * 0.5, sz, sz);
            ctx.strokeStyle = eColor;
            ctx.lineWidth = 1.6;
            ctx.strokeRect(sx - sz * 0.5, sy + yOff - sz * 0.5, sz, sz);
          } else {
            ctx.beginPath();
            ctx.arc(sx, sy + yOff, tileSize * 0.34, 0, Math.PI * 2);
            ctx.strokeStyle = '#22D3EE';
            ctx.lineWidth = 2.4;
            ctx.stroke();
          }
        }
      }

      // 2. Depth-sort pillars, summons & fighters row-by-row (by gy)
      const renderItems: { depth: number; draw: () => void }[] = [];

      for (const obs of state.obstacles) {
        const { sx, sy, tileW } = gridToScreen(obs.x, obs.y, width, height, gSize);
        renderItems.push({
          depth: obs.y + 0.1,
          draw: () => drawPillar(sx, sy, tileW, theme, textures),
        });
      }

      for (const ent of state.entities) {
        if (ent.kind === 'summon' || ent.kind === 'bomb' || ent.kind === 'turret') {
          const onHill = isHillTile(ent.pos, state.hillTiles);
          const sameTileFighter =
            (state.king && state.king.hp > 0 && state.king.pos.x === ent.pos.x && state.king.pos.y === ent.pos.y) ||
            (state.challenger &&
              state.challenger.hp > 0 &&
              state.challenger.pos.x === ent.pos.x &&
              state.challenger.pos.y === ent.pos.y);
          const enemy = ent.ownerTeam === 'king' ? state.challenger : state.king;
          renderItems.push({
            depth: ent.pos.y + 0.28,
            draw: () =>
              drawSummonEntity(
                ent,
                onHill,
                Boolean(sameTileFighter),
                enemy?.pos ?? null,
                width,
                height,
                gSize,
                nowSec,
              ),
          });
        }
      }

      if (state.king && state.king.hp > 0) {
        const vis = syncFighterVis(state.king, simDt || dt * 0.5);
        const onHill = isHillTile(state.king.pos, state.hillTiles);
        renderItems.push({
          depth: vis.renderY + 0.2,
          draw: () =>
            drawCombatant(
              state.king!,
              vis,
              state.phase === 'fighting' && state.activeTurn === 'king',
              onHill,
              width,
              height,
              gSize,
              nowSec,
            ),
        });
      }

      if (state.challenger && state.challenger.hp > 0) {
        const vis = syncFighterVis(state.challenger, simDt || dt * 0.5);
        const onHill = isHillTile(state.challenger.pos, state.hillTiles);
        renderItems.push({
          depth: vis.renderY + 0.2,
          draw: () =>
            drawCombatant(
              state.challenger!,
              vis,
              state.phase === 'fighting' && state.activeTurn === 'challenger',
              onHill,
              width,
              height,
              gSize,
              nowSec,
            ),
        });
      }

      renderItems.sort((a, b) => a.depth - b.depth);
      for (const item of renderItems) {
        item.draw();
      }

      // 3. Projectiles
      const nextProj: ActiveProjectile[] = [];
      for (const pr of projectilesRef.current) {
        pr.progress += dt / pr.duration;
        if (pr.progress >= 1) continue;
        nextProj.push(pr);
        const t = pr.progress;
        const arc = Math.sin(t * Math.PI) * 24;
        const px = pr.fromX + (pr.toX - pr.fromX) * t;
        const py = pr.fromY + (pr.toY - pr.fromY) * t - arc;

        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = pr.color;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      projectilesRef.current = nextProj;

      // 4. Pooled Particles
      const pool = particlesRef.current;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = pool[i];
        if (!p.active) continue;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
        const alpha = 1 - p.age / p.life;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 5. Floating Damage / Heal Numbers
      const nextFloats: FloatingText[] = [];
      for (const ft of floatTextsRef.current) {
        ft.age += dt;
        if (ft.age >= ft.duration) continue;
        nextFloats.push(ft);
        if (ft.age < 0) continue;
        const prog = ft.age / ft.duration;
        const alpha = prog < 0.7 ? 1 : 1 - (prog - 0.7) / 0.3;
        const y = ft.y - prog * 30;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${Math.round(13.5 * ft.scale)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(8, 11, 16, 0.95)';
        ctx.strokeText(ft.text, ft.x, y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, y);
        ctx.restore();
      }
      floatTextsRef.current = nextFloats;

      // Subtle Arena caption in corner (excluded in Stream/OBS mode)
      if (!streamModeRef.current) {
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = theme.hillTile.rune;
        ctx.fillText(`${theme.name} · Colina: +65 Escudo/turno · +12% Daño`, 14, height - 12);

        if (state.phase === 'awaiting') {
          ctx.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(8, 12, 16, 0.9)';
          const waitText = !state.king
            ? 'Esperando participantes (!pvp <clase> <elemento>)...'
            : 'Esperando retador (!pvp <clase> <elemento>)...';
          ctx.strokeText(waitText, width * 0.5, height - 30);
          ctx.fillStyle = 'rgba(241, 236, 225, 0.92)';
          ctx.fillText(waitText, width * 0.5, height - 30);
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro.disconnect();
    };
  }, []);

  void ELEMENT_LABELS;
  void isObstacle;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden ${
        streamMode ? 'bg-transparent' : 'rounded-xl border border-indigo-400/30 bg-[#09091A]'
      }`}
    >
      <canvas ref={canvasRef} data-testid="arena-canvas" className="block h-full w-full" />

      {!streamMode && onSelectTheme && (
        <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-md border border-indigo-400/35 bg-[#101326]/92 px-2.5 py-1.5 shadow-md sm:top-3 sm:left-3">
          <span className="text-[11px] font-semibold tracking-wide text-slate-300 whitespace-nowrap">Arena</span>
          <select
            aria-label="Arena temática"
            value={arenaState.arenaThemeId}
            onChange={(e) => onSelectTheme(e.target.value as ArenaThemeId)}
            className="cursor-pointer rounded border border-indigo-400/35 bg-[#171C36] px-2 py-0.5 text-xs font-semibold text-amber-200 outline-none focus:border-amber-400"
          >
            {ARENA_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div
        data-testid="css-particles-layer"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {cssParticles.map((p) => (
          <span
            key={p.id}
            className="css-particle"
            style={
              {
                left: `${p.x}px`,
                top: `${p.y}px`,
                width: `${p.size}px`,
                height: `${p.size}px`,
                backgroundColor: p.color,
                boxShadow: `0 0 8px ${p.color}`,
                '--px': `${p.px}px`,
                '--py': `${p.py}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
