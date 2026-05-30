// ============================================================
//  坦克大战 — 游戏结束蒙层（含难度选择）
// ============================================================

import React from 'react';
import { Difficulty, DIFFICULTY_NAMES, DIFFICULTY_ICONS, DIFFICULTY_DESCRIPTIONS } from '../engine/types';
import type { Difficulty as DifficultyType, PlayerSpecialSkills } from '../engine/types';
import { SPECIAL_SKILL_ICONS, SPECIAL_SKILL_NAMES, SpecialSkillType } from '../engine/types';

interface GameOverOverlayProps {
  gameOver: boolean;
  score: number;
  kills: number;
  timeSurvived: number;
  level: number;
  difficulty: DifficultyType;
  specialSkills: PlayerSpecialSkills;
  onRestart: () => void;
  onBackToMenu: () => void;
  onChangeDifficulty: (difficulty: DifficultyType) => void;
}

export const GameOverOverlay: React.FC<GameOverOverlayProps> = ({
  gameOver, kills, timeSurvived, level, specialSkills, onRestart, onBackToMenu, onChangeDifficulty,
}) => {
  if (!gameOver) return null;

  const minutes = Math.floor(timeSurvived / 60);
  const seconds = timeSurvived % 60;

  const unlockedSpecial = Object.values(SpecialSkillType)
    .filter(t => specialSkills[t]?.level > 0);

  const difficulties = Object.values(Difficulty) as DifficultyType[];

  return (
    <div style={styles.overlay}>
      <h1 style={styles.title}>💥 游戏结束</h1>

      <div style={styles.stats}>
        <div style={styles.statRow}>
          <span style={styles.statLabel}>💀 击杀数</span>
          <span style={styles.statValue}>{kills}</span>
        </div>
        <div style={styles.statRow}>
          <span style={styles.statLabel}>⭐ 最高等级</span>
          <span style={styles.statValue}>{level}</span>
        </div>
        <div style={styles.statRow}>
          <span style={styles.statLabel}>⏱ 存活时间</span>
          <span style={styles.statValue}>{minutes}:{seconds.toString().padStart(2, '0')}</span>
        </div>
        {unlockedSpecial.length > 0 && (
          <div style={styles.statRow}>
            <span style={styles.statLabel}>🔮 特殊技能</span>
            <span style={styles.specialValue}>
              {unlockedSpecial.map(t => `${SPECIAL_SKILL_ICONS[t]}${SPECIAL_SKILL_NAMES[t]} Lv.${specialSkills[t].level}`).join(', ')}
            </span>
          </div>
        )}
      </div>

      {/* 难度选择 */}
      <div style={styles.diffSection}>
        <p style={styles.diffLabel}>选择难度重新开始：</p>
        <div style={styles.diffRow}>
          {difficulties.map((diff) => (
            <div
              key={diff}
              style={styles.diffCard}
              onClick={() => onChangeDifficulty(diff)}
            >
              <span style={styles.diffIcon}>{DIFFICULTY_ICONS[diff]}</span>
              <span style={styles.diffName}>{DIFFICULTY_NAMES[diff]}</span>
              <span style={styles.diffDesc}>{DIFFICULTY_DESCRIPTIONS[diff]}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={styles.btnRow}>
        <button style={styles.btnRestart} onClick={onRestart}>🔄 同难度重开</button>
        <button style={styles.btnMenu} onClick={onBackToMenu}>← 返回主菜单</button>
      </div>
      <p style={styles.hint}>按 R 键同难度重开 · 点击难度卡片切换难度</p>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    background: 'rgba(0,0,0,0.82)',
    borderRadius: 4,
    zIndex: 10,
  },
  title: {
    color: '#ff4444',
    fontSize: 34,
    margin: 0,
    marginBottom: 6,
    textShadow: '0 0 20px rgba(255,0,0,0.5)',
  },
  stats: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    marginBottom: 10,
    background: 'rgba(255,255,255,0.05)',
    padding: '10px 18px',
    borderRadius: 10,
    maxWidth: 320,
  },
  statRow: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 12,
    fontSize: 13,
  },
  statLabel: { color: '#ccc' },
  statValue: { color: '#ffd700', fontWeight: 'bold' },
  specialValue: { color: '#c97dff', fontWeight: 'bold', fontSize: 10, maxWidth: 180, textAlign: 'right' },
  diffSection: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  diffLabel: {
    color: '#aaa',
    fontSize: 13,
    margin: 0,
  },
  diffRow: {
    display: 'flex',
    gap: 8,
  },
  diffCard: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    padding: '8px 14px',
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 10,
    cursor: 'pointer',
    transition: 'border-color 0.2s, background 0.2s',
  },
  diffIcon: { fontSize: 22 },
  diffName: { color: '#fff', fontSize: 13, fontWeight: 'bold' },
  diffDesc: { color: '#888', fontSize: 10, maxWidth: 100, textAlign: 'center' },
  btnRow: {
    display: 'flex',
    gap: 10,
  },
  btnRestart: {
    padding: '8px 22px',
    fontSize: 14,
    background: '#e94560',
    color: '#fff',
    border: 'none',
    borderRadius: 8,
    cursor: 'pointer',
  },
  btnMenu: {
    padding: '8px 22px',
    fontSize: 14,
    background: '#0f3460',
    color: '#fff',
    border: '1px solid #4fc3f7',
    borderRadius: 8,
    cursor: 'pointer',
  },
  hint: {
    color: '#666',
    fontSize: 10,
    marginTop: 6,
  },
};
