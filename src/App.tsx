/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Crosshair, Skull, Heart, Shield, Zap } from 'lucide-react';

// --- Constants & Types ---

const TILE_SIZE = 64;
const MAP_SIZE = 16;
const FOV = Math.PI / 2.2; // ~82 degrees
const MAX_DEPTH = 16 * TILE_SIZE;

// --- Textures (Procedural) ---
const createWallTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#333';
  for (let i = 0; i < 64; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0); ctx.lineTo(i, 64);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i); ctx.lineTo(64, i);
    ctx.stroke();
  }
  return canvas;
};

const MAP = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0, 1],
  [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
  [1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1],
  [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

interface Player {
  x: number;
  y: number;
  angle: number;
  health: number;
  ammo: number;
}

interface Enemy {
  x: number;
  y: number;
  health: number;
  alive: boolean;
  type: 'imp' | 'demon';
}

// --- Main Component ---

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [renderScale, setRenderScale] = useState(0.5); // FSR-like scaling
  const [useFSR, setUseFSR] = useState(true);
  const [useAA, setUseAA] = useState(true);
  const [gameState, setGameState] = useState<'playing' | 'dead' | 'won'>('playing');
  
  // High-frequency state in refs to avoid React render loops
  const playerRef = useRef<Player>({
    x: 100,
    y: 100,
    angle: 0,
    health: 100,
    ammo: 100,
  });
  const enemiesRef = useRef<Enemy[]>([
    { x: 400, y: 400, health: 50, alive: true, type: 'imp' },
    { x: 600, y: 200, health: 50, alive: true, type: 'demon' },
    { x: 800, y: 800, health: 50, alive: true, type: 'imp' },
    { x: 200, y: 800, health: 50, alive: true, type: 'demon' },
    { x: 500, y: 600, health: 50, alive: true, type: 'imp' },
  ]);
  const scoreRef = useRef(0);
  const damageFlashRef = useRef(0);
  const damageDirectionRef = useRef<number | null>(null);
  const bobbingRef = useRef(0);
  const swayRef = useRef(0);
  const lastFireTimeRef = useRef(0);
  
  const [isFiring, setIsFiring] = useState(false);
  const [, setTick] = useState(0); // Force re-render for HUD

  const keys = useRef<{ [key: string]: boolean }>({});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => { keys.current[e.code] = true; };
    const handleKeyUp = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const fire = () => {
    const now = Date.now();
    if (now - lastFireTimeRef.current < 250) return;
    if (playerRef.current.ammo <= 0) return;

    setIsFiring(true);
    lastFireTimeRef.current = now;
    playerRef.current.ammo -= 1;

    // Hit detection logic is handled inside the draw loop for simplicity in this raycaster
    setTimeout(() => setIsFiring(false), 100);
  };

  useEffect(() => {
    let animationFrameId: number;

    const update = () => {
      if (gameState !== 'playing') {
        animationFrameId = requestAnimationFrame(update);
        return;
      }

      const player = playerRef.current;
      const enemies = enemiesRef.current;

      // Player Movement
      const moveSpeed = 3;
      const rotSpeed = 0.05;
      let isMoving = false;

      if (keys.current['KeyW']) {
        const nx = player.x + Math.cos(player.angle) * moveSpeed;
        const ny = player.y + Math.sin(player.angle) * moveSpeed;
        if (MAP[Math.floor(ny / TILE_SIZE)][Math.floor(nx / TILE_SIZE)] === 0) {
          player.x = nx; player.y = ny;
          isMoving = true;
        }
      }
      if (keys.current['KeyS']) {
        const nx = player.x - Math.cos(player.angle) * moveSpeed;
        const ny = player.y - Math.sin(player.angle) * moveSpeed;
        if (MAP[Math.floor(ny / TILE_SIZE)][Math.floor(nx / TILE_SIZE)] === 0) {
          player.x = nx; player.y = ny;
          isMoving = true;
        }
      }
      if (keys.current['KeyA']) { player.angle -= rotSpeed; swayRef.current -= 2; }
      if (keys.current['KeyD']) { player.angle += rotSpeed; swayRef.current += 2; }
      if (keys.current['ArrowLeft']) { player.angle -= rotSpeed; swayRef.current -= 2; }
      if (keys.current['ArrowRight']) { player.angle += rotSpeed; swayRef.current += 2; }
      if (keys.current['Space']) fire();

      if (isMoving) {
        bobbingRef.current += 0.15;
      } else {
        bobbingRef.current *= 0.9;
      }
      swayRef.current *= 0.8;

      // Enemy AI
      enemies.forEach(enemy => {
        if (!enemy.alive) return;
        
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < 30) {
          // Attack player
          player.health = Math.max(0, player.health - 0.2);
          damageFlashRef.current = 15;
          
          let relAngle = Math.atan2(dy, dx) - player.angle;
          while (relAngle < -Math.PI) relAngle += 2 * Math.PI;
          while (relAngle > Math.PI) relAngle -= 2 * Math.PI;
          damageDirectionRef.current = relAngle;
          
          if (player.health < 1) setGameState('dead');
        }

        if (dist < 500 && dist > 30) {
          const ex = enemy.x + (dx / dist) * 1.0;
          const ey = enemy.y + (dy / dist) * 1.0;
          if (MAP[Math.floor(ey / TILE_SIZE)][Math.floor(ex / TILE_SIZE)] === 0) {
            enemy.x = ex; enemy.y = ey;
          }
        }
      });

      // Win condition
      if (enemies.every(e => !e.alive)) {
        setGameState('won');
      }

      if (damageFlashRef.current > 0) {
        damageFlashRef.current -= 1;
        if (damageFlashRef.current <= 0) damageDirectionRef.current = null;
      }

      draw();
      setTick(t => t + 1);
      animationFrameId = requestAnimationFrame(update);
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const player = playerRef.current;
      const enemies = enemiesRef.current;

      const width = canvas.width;
      const height = canvas.height;
      
      // FSR & AA Simulation
      const aaMultiplier = useAA ? 2 : 1;
      const internalWidth = useFSR ? width * renderScale : width;
      const resolution = Math.floor(internalWidth / 2) * aaMultiplier;

      // Clear
      ctx.imageSmoothingEnabled = useAA;
      ctx.fillStyle = '#050505';
      ctx.fillRect(0, 0, width, height / 2); // Ceiling
      ctx.fillStyle = '#151515';
      ctx.fillRect(0, height / 2, width, height / 2); // Floor

      const rayWidth = width / resolution;
      const zBuffer: number[] = [];

      // Raycasting
      for (let i = 0; i < resolution; i++) {
        const rayAngle = player.angle - FOV / 2 + (i / resolution) * FOV;
        let distance = 0;
        let hitWall = false;

        const eyeX = Math.cos(rayAngle);
        const eyeY = Math.sin(rayAngle);

        while (!hitWall && distance < MAX_DEPTH) {
          distance += 1.5;
          const testX = Math.floor((player.x + eyeX * distance) / TILE_SIZE);
          const testY = Math.floor((player.y + eyeY * distance) / TILE_SIZE);

          if (testX < 0 || testX >= MAP_SIZE || testY < 0 || testY >= MAP_SIZE) {
            hitWall = true;
            distance = MAX_DEPTH;
          } else if (MAP[testY][testX] > 0) {
            hitWall = true;
          }
        }

        const correctedDist = distance * Math.cos(rayAngle - player.angle);
        zBuffer[i] = correctedDist;

        const wallHeight = (TILE_SIZE * height) / correctedDist;
        
        const fog = Math.max(0, 1 - correctedDist / MAX_DEPTH);
        const r = Math.floor(180 * fog);
        const g = Math.floor(160 * fog);
        const b = Math.floor(140 * fog);
        
        const gradient = ctx.createLinearGradient(0, (height - wallHeight) / 2, 0, (height + wallHeight) / 2);
        gradient.addColorStop(0, `rgb(${r*0.8}, ${g*0.8}, ${b*0.8})`);
        gradient.addColorStop(0.5, `rgb(${r}, ${g}, ${b})`);
        gradient.addColorStop(1, `rgb(${r*0.6}, ${g*0.6}, ${b*0.6})`);
        ctx.fillStyle = gradient;
        
        ctx.fillRect(i * rayWidth, (height - wallHeight) / 2, rayWidth + 1, wallHeight);
      }

      // Draw Sprites
      const sortedEnemies = [...enemies]
        .map(e => {
          const dx = e.x - player.x;
          const dy = e.y - player.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          let angle = Math.atan2(dy, dx) - player.angle;
          
          while (angle < -Math.PI) angle += 2 * Math.PI;
          while (angle > Math.PI) angle -= 2 * Math.PI;
          
          return { ...e, dist, angle };
        })
        .filter(e => e.alive && Math.abs(e.angle) < FOV)
        .sort((a, b) => b.dist - a.dist);

      sortedEnemies.forEach(enemy => {
        const spriteHeight = (TILE_SIZE * height) / enemy.dist;
        const spriteWidth = spriteHeight;
        const screenX = (0.5 * (enemy.angle / (FOV / 2)) + 0.5) * width;
        
        const rayIdx = Math.floor((screenX / width) * resolution);
        const clampedRayIdx = Math.max(0, Math.min(resolution - 1, rayIdx));
        
        if (zBuffer[clampedRayIdx] > enemy.dist - 5) {
          const fog = Math.max(0, 1 - enemy.dist / MAX_DEPTH);
          const baseColor = enemy.type === 'imp' ? [180, 160, 140] : [100, 100, 120];
          const color = `rgb(${baseColor[0]*fog}, ${baseColor[1]*fog}, ${baseColor[2]*fog})`;
          
          ctx.save();
          ctx.translate(screenX, height / 2 + spriteHeight / 4);
          
          // Draw Humanoid Person
          // Head
          ctx.fillStyle = `rgb(${220*fog}, ${180*fog}, ${160*fog})`;
          ctx.beginPath();
          ctx.arc(0, -spriteHeight / 2.5, spriteWidth / 6, 0, Math.PI * 2);
          ctx.fill();
          
          // Body/Torso
          ctx.fillStyle = color;
          ctx.fillRect(-spriteWidth / 4, -spriteHeight / 4, spriteWidth / 2, spriteHeight / 2);
          
          // Arms
          ctx.strokeStyle = color;
          ctx.lineWidth = spriteWidth / 10;
          ctx.beginPath();
          ctx.moveTo(-spriteWidth / 4, -spriteHeight / 4);
          ctx.lineTo(-spriteWidth / 2.5, spriteHeight / 8);
          ctx.moveTo(spriteWidth / 4, -spriteHeight / 4);
          ctx.lineTo(spriteWidth / 2.5, spriteHeight / 8);
          ctx.stroke();
          
          // Legs
          ctx.beginPath();
          ctx.moveTo(-spriteWidth / 8, spriteHeight / 4);
          ctx.lineTo(-spriteWidth / 6, spriteHeight / 2);
          ctx.moveTo(spriteWidth / 8, spriteHeight / 4);
          ctx.lineTo(spriteWidth / 6, spriteHeight / 2);
          ctx.stroke();

          // Eyes
          ctx.fillStyle = '#ff0000';
          ctx.shadowBlur = 5;
          ctx.shadowColor = '#ff0000';
          ctx.fillRect(-spriteWidth / 12, -spriteHeight / 2.4, 2, 2);
          ctx.fillRect(spriteWidth / 12 - 2, -spriteHeight / 2.4, 2, 2);
          
          ctx.restore();
          
          // Health bar
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.fillRect(screenX - spriteWidth / 3, (height - spriteHeight) / 2 - 20, spriteWidth / 1.5, 6);
          ctx.fillStyle = '#0f0';
          ctx.fillRect(screenX - spriteWidth / 3, (height - spriteHeight) / 2 - 20, (enemy.health / 50) * (spriteWidth / 1.5), 6);
        }
      });

      // Shooting
      if (isFiring) {
        const centerRay = Math.floor(resolution / 2);
        const target = sortedEnemies.find(e => {
          const screenX = (0.5 * (e.angle / (FOV / 2)) + 0.5) * width;
          const spriteWidth = (TILE_SIZE * height) / e.dist;
          return Math.abs(screenX - width / 2) < spriteWidth / 3 && zBuffer[centerRay] > e.dist;
        });

        if (target) {
          const actualEnemy = enemies.find(e => e.x === target.x && e.y === target.y);
          if (actualEnemy) {
            actualEnemy.health -= 25;
            if (actualEnemy.health <= 0) {
              actualEnemy.alive = false;
              scoreRef.current += 100;
            }
          }
        }
      }
    };

    update();
    return () => cancelAnimationFrame(animationFrameId);
  }, [gameState, useFSR, renderScale, isFiring]);

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden font-mono text-white select-none">
      {/* Game Canvas */}
      <div className="absolute inset-0 flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={3840}
          height={2160}
          className={`w-full h-full object-cover ${useFSR && !useAA ? 'image-pixelated' : ''}`}
          style={{ 
            imageRendering: (useFSR && !useAA) ? 'pixelated' : 'auto',
            filter: useFSR ? 'contrast(1.1) saturate(1.2) brightness(1.1)' : 'none' // Simulating FSR sharpening/post
          }}
        />
      </div>

      {/* Settings Overlay */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex gap-4 z-30">
        <div className="bg-black/60 backdrop-blur-md border border-white/10 p-2 rounded-lg flex items-center gap-4">
          <div className="flex flex-col">
            <span className="text-[10px] text-gray-400 uppercase font-bold">Resolution</span>
            <span className="text-xs">4K (3840x2160)</span>
          </div>
          <div className="h-8 w-px bg-white/10" />
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-400 uppercase font-bold">AMD FSR</span>
            <button 
              onClick={() => setUseFSR(!useFSR)}
              className={`px-3 py-1 rounded text-[10px] font-bold transition-colors ${useFSR ? 'bg-orange-500 text-white' : 'bg-gray-700 text-gray-300'}`}
            >
              {useFSR ? 'ULTRA QUALITY' : 'OFF'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-gray-400 uppercase font-bold">Anti-Aliasing</span>
            <button 
              onClick={() => setUseAA(!useAA)}
              className={`px-3 py-1 rounded text-[10px] font-bold transition-colors ${useAA ? 'bg-blue-500 text-white' : 'bg-gray-700 text-gray-300'}`}
            >
              {useAA ? 'SMAA' : 'OFF'}
            </button>
          </div>
          {useFSR && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-gray-400 uppercase font-bold">Scale</span>
              <input 
                type="range" min="0.2" max="1.0" step="0.1" 
                value={renderScale} 
                onChange={(e) => setRenderScale(parseFloat(e.target.value))}
                className="w-20 accent-orange-500"
              />
              <span className="text-[10px] w-8">{Math.round(renderScale * 100)}%</span>
            </div>
          )}
        </div>
      </div>

      {/* Damage Flash */}
      {damageFlashRef.current > 0 && (
        <div 
          className="absolute inset-0 bg-red-600 pointer-events-none z-40 transition-opacity duration-75" 
          style={{ opacity: damageFlashRef.current / 30 }}
        />
      )}

      {/* Directional Damage Indicator */}
      {damageDirectionRef.current !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 pointer-events-none z-40 flex items-center justify-center overflow-hidden"
        >
          <div 
            className="w-[150%] h-[150%] border-[40px] border-red-600/40 rounded-full blur-2xl"
            style={{
              transform: `rotate(${damageDirectionRef.current}rad) translateX(10%)`
            }}
          />
        </motion.div>
      )}

      {/* Crosshair */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <Crosshair className="text-red-500 opacity-50" size={32} />
      </div>

      {/* Weapon */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-96 h-96 pointer-events-none z-20">
        <motion.div
          animate={{ 
            y: isFiring ? [0, 40, 0] : Math.sin(bobbingRef.current) * 15,
            x: swayRef.current * 5,
            scale: isFiring ? [1, 1.1, 1] : 1
          }}
          className="w-full h-full flex flex-col items-center justify-end"
        >
          {/* High-res weapon silhouette */}
          <div className="w-24 h-48 bg-gradient-to-b from-gray-600 to-gray-900 border-x-4 border-black rounded-t-2xl shadow-2xl" />
          <div className="w-40 h-24 bg-gradient-to-b from-gray-800 to-black rounded-b-2xl shadow-2xl" />
          
          {/* Muzzle Flash */}
          {isFiring && (
            <motion.div
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: [1, 0], scale: [1, 3] }}
              className="absolute top-10 w-48 h-48 bg-orange-500/40 rounded-full blur-3xl"
            />
          )}
        </motion.div>
      </div>

      {/* HUD */}
      <div className="absolute bottom-0 left-0 right-0 h-24 bg-gray-900 border-t-4 border-gray-800 flex items-center justify-between px-8 z-10">
        <div className="flex flex-col items-center">
          <span className="text-xs text-gray-500">AMMO</span>
          <div className="flex items-center gap-2">
            <Zap className="text-yellow-500" size={20} />
            <span className="text-3xl font-bold">{Math.floor(playerRef.current.ammo)}</span>
          </div>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs text-gray-500">HEALTH</span>
          <div className="flex items-center gap-2">
            <Heart className="text-red-500" size={20} />
            <span className={`text-3xl font-bold ${playerRef.current.health < 25 ? 'animate-pulse text-red-500' : ''}`}>
              {Math.ceil(playerRef.current.health)}%
            </span>
          </div>
        </div>

        {/* Doom Face */}
        <div className="w-16 h-16 bg-gray-800 border-2 border-gray-700 rounded flex items-center justify-center overflow-hidden">
          <motion.div
            animate={{
              rotate: [0, 5, -5, 0],
              x: playerRef.current.health < 50 ? [0, 2, -2, 0] : 0
            }}
            transition={{ repeat: Infinity, duration: 2 }}
            className="text-4xl"
          >
            {playerRef.current.health > 75 ? '😎' : playerRef.current.health > 50 ? '😐' : playerRef.current.health > 25 ? '😟' : '💀'}
          </motion.div>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs text-gray-500">ARMOR</span>
          <div className="flex items-center gap-2">
            <Shield className="text-blue-500" size={20} />
            <span className="text-3xl font-bold">0%</span>
          </div>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs text-gray-500">SCORE</span>
          <div className="flex items-center gap-2">
            <Skull className="text-purple-500" size={20} />
            <span className="text-3xl font-bold">{scoreRef.current}</span>
          </div>
        </div>
      </div>

      {/* Overlays */}
      <AnimatePresence>
        {gameState === 'dead' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 bg-red-900/80 flex flex-col items-center justify-center z-50"
          >
            <h1 className="text-8xl font-black mb-4 tracking-tighter">YOU DIED</h1>
            <p className="text-2xl mb-8">FINAL SCORE: {scoreRef.current}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-8 py-4 bg-white text-black font-bold hover:bg-gray-200 transition-colors"
            >
              RETRY MISSION
            </button>
          </motion.div>
        )}
        {gameState === 'won' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 bg-green-900/80 flex flex-col items-center justify-center z-50"
          >
            <h1 className="text-8xl font-black mb-4 tracking-tighter">VICTORY</h1>
            <p className="text-2xl mb-8">ALL THREATS ELIMINATED | SCORE: {scoreRef.current}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-8 py-4 bg-white text-black font-bold hover:bg-gray-200 transition-colors"
            >
              PLAY AGAIN
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimap */}
      <div className="absolute top-4 right-4 w-48 h-48 bg-black/80 border-2 border-gray-700 rounded overflow-hidden z-20">
        <div className="relative w-full h-full">
          {/* Map Walls */}
          {MAP.map((row, y) => row.map((cell, x) => (
            cell === 1 && (
              <div 
                key={`${x}-${y}`}
                className="absolute bg-gray-600"
                style={{
                  left: `${(x / MAP_SIZE) * 100}%`,
                  top: `${(y / MAP_SIZE) * 100}%`,
                  width: `${100 / MAP_SIZE}%`,
                  height: `${100 / MAP_SIZE}%`,
                }}
              />
            )
          )))}
          {/* Enemies on Minimap */}
          {enemiesRef.current.map((enemy, i) => enemy.alive && (
            <div 
              key={i}
              className="absolute w-1.5 h-1.5 bg-red-500 rounded-full"
              style={{
                left: `${(enemy.x / (MAP_SIZE * TILE_SIZE)) * 100}%`,
                top: `${(enemy.y / (MAP_SIZE * TILE_SIZE)) * 100}%`,
                transform: 'translate(-50%, -50%)'
              }}
            />
          ))}
          {/* Player on Minimap */}
          <div 
            className="absolute w-2 h-2 bg-green-500 rounded-full"
            style={{
              left: `${(playerRef.current.x / (MAP_SIZE * TILE_SIZE)) * 100}%`,
              top: `${(playerRef.current.y / (MAP_SIZE * TILE_SIZE)) * 100}%`,
              transform: 'translate(-50%, -50%)'
            }}
          >
            {/* Direction Indicator */}
            <div 
              className="absolute w-4 h-0.5 bg-green-400 origin-left"
              style={{
                left: '50%',
                top: '50%',
                transform: `rotate(${playerRef.current.angle}rad)`
              }}
            />
          </div>
        </div>
      </div>

      {/* Instructions */}
      <div className="absolute top-4 left-4 bg-black/50 p-4 rounded border border-white/20 text-xs">
        <p>WASD / ARROWS TO MOVE</p>
        <p>SPACE TO FIRE</p>
      </div>
    </div>
  );
}
