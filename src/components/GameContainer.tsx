// ============================================================
//  坦克大战 — 游戏容器
// ============================================================

import React from 'react';
import { GameCanvas } from './GameCanvas';
import { HUD } from './HUD';
import { FlipCardModal } from './FlipCardModal';
import { GameOverOverlay } from './GameOverOverlay';
import { useGameEngine } from '../hooks/useGameEngine';
import type { ThemeConfig, Difficulty as DifficultyType } from '../engine/types';

interface GameContainerProps {
  theme: ThemeConfig;
  difficulty: DifficultyType;
  onBackToMenu: () => void;
  onChangeDifficulty: (difficulty: DifficultyType) => void;
}

export const GameContainer: React.FC<GameContainerProps> = ({
  theme, difficulty, onBackToMenu, onChangeDifficulty,
}) => {
  const { canvasRef, state, restart, applyFlipChoice, toggleSound } = useGameEngine(theme, difficulty);

  const handleChangeDifficulty = (newDifficulty: DifficultyType) => {
    onChangeDifficulty(newDifficulty);
    // useEffect 重建引擎后自动以新难度开始
  };

  return (
    <div style={styles.wrapper}>
      <div style={styles.topBar}>
        <button style={styles.backBtn} onClick={onBackToMenu}>← 返回选择</button>
        <div style={styles.topRight}>
          <button style={styles.soundBtn} onClick={toggleSound} title={state.soundMuted ? '开启音效' : '静音'}>
            {state.soundMuted ? '🔇' : '🔊'}
          </button>
          <button style={styles.restartBtn} onClick={restart}>🔄 重新开始</button>
        </div>
      </div>

      <HUD state={state} />

      <div style={styles.gameArea}>
        <GameCanvas canvasRef={canvasRef} />

        {state.showFlipCards && state.flipData && (
          <FlipCardModal
            data={state.flipData}
            level={state.level}
            onChoose={applyFlipChoice}
          />
        )}

        <GameOverOverlay
          gameOver={state.gameOver}
          score={state.score}
          kills={state.kills}
          timeSurvived={state.timeSurvived}
          level={state.level}
          difficulty={difficulty}
          specialSkills={state.specialSkills}
          onRestart={restart}
          onBackToMenu={onBackToMenu}
          onChangeDifficulty={handleChangeDifficulty}
        />
      </div>

      <div style={styles.controls}>
        <span><kbd>↑↓←→</kbd>/<kbd>WASD</kbd> 移动</span>
        <span><kbd>Space</kbd> 射击</span>
        <span><kbd>Enter</kbd> 暂停</span>
        <span><kbd>R</kbd> 重开</span>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    background: '#16213e', padding: '12px 20px', borderRadius: 16,
    boxShadow: '0 8px 32px rgba(0,0,0,0.6)', border: '2px solid #0f3460', maxWidth: '90vw',
  },
  topBar: { display: 'flex', justifyContent: 'space-between', marginBottom: 6 },
  topRight: { display: 'flex', gap: 8 },
  backBtn: { background: 'transparent', border: '1px solid #0f3460', color: '#888', padding: '4px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 },
  soundBtn: { background: 'transparent', border: '1px solid #0f3460', color: '#888', padding: '4px 8px', borderRadius: 6, cursor: 'pointer', fontSize: 16 },
  restartBtn: { background: 'transparent', border: '1px solid #0f3460', color: '#888', padding: '4px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12 },
  gameArea: { position: 'relative', display: 'inline-block' },
  controls: { display: 'flex', justifyContent: 'center', gap: 16, color: '#666', fontSize: 12, paddingTop: 8, flexWrap: 'wrap' },
};
