// ============================================================
//  坦克大战 — React Hook：连接引擎与 React 状态
// ============================================================

import { useRef, useEffect, useState, useCallback } from 'react';
import { GameEngine } from '../engine/GameEngine';
import type { GameState, ThemeConfig, Difficulty as DifficultyType } from '../engine/types';
import { Difficulty } from '../engine/types';
import { createDefaultSkills } from '../engine/constants';

const INITIAL_STATE: GameState = {
  score: 0, hp: 5, maxHp: 5, attack: 2, level: 0,
  expProgress: 0, expNeeded: 5, kills: 0, timeSurvived: 0,
  gameOver: false, paused: false, upgrading: false,
  showFlipCards: false, flipData: null,
  themeId: 'forest', difficulty: Difficulty.NORMAL,
  skills: createDefaultSkills(),
  specialSkills: createDefaultSkills().special,
  hasLargeTankWarning: false, soundMuted: false,
  weaponLevels: {}, specialPickCount: 0,
};

export function useGameEngine(theme: ThemeConfig, difficulty: DifficultyType) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [state, setState] = useState<GameState>({
    ...INITIAL_STATE, themeId: theme.id, difficulty,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || engineRef.current) return;
    const engine = new GameEngine(canvas, theme, difficulty);
    engineRef.current = engine;
    engine.onStateChange = (newState: GameState) => setState(newState);
    engine.start();

    const hkd = (e: KeyboardEvent) => { engine.handleKeyDown(e.key); if (e.key === ' ') e.preventDefault(); };
    const hku = (e: KeyboardEvent) => engine.handleKeyUp(e.key);
    window.addEventListener('keydown', hkd); window.addEventListener('keyup', hku);
    return () => { engine.stop(); window.removeEventListener('keydown', hkd); window.removeEventListener('keyup', hku); engineRef.current = null; };
  }, [theme, difficulty]);

  const restart = useCallback(() => engineRef.current?.restart(), []);
  const applyFlipChoice = useCallback((cat: string, key: string) => engineRef.current?.applyFlipChoice(cat, key), []);
  const toggleSound = useCallback(() => engineRef.current?.toggleSound(), []);

  return { canvasRef, state, restart, applyFlipChoice, toggleSound };
}
