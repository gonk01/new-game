// ============================================================
//  坦克大战 — 翻转卡片升级弹窗
// ============================================================

import React, { useState } from 'react';
import type { FlipCardData, UpgradeOption } from '../engine/types';
import { CATEGORY_NAMES, CATEGORY_ICONS } from '../engine/types';

interface Props {
  data: FlipCardData;
  level: number;
  onChoose: (category: string, key: string) => void;
}

const CATEGORIES = [
  { key: 'basic', color: '#4caf50', glow: 'rgba(76,175,80,0.4)' },
  { key: 'weapon', color: '#ff9800', glow: 'rgba(255,152,0,0.4)' },
  { key: 'special', color: '#c97dff', glow: 'rgba(201,125,255,0.4)' },
];

const SUB_CHOICES: Record<string, { key: string; icon: string; name: string }[]> = {
  iceSlow: [{ key: 'cooldown', icon: '⏱️', name: '缩减冷却' }, { key: 'slow', icon: '🧊', name: '增强减速' }],
  clone:  [{ key: 'cooldown', icon: '⏱️', name: '缩减冷却' }, { key: 'count', icon: '👥', name: '增加数量' }],
};

export const FlipCardModal: React.FC<Props> = ({ data, level, onChoose }) => {
  const [flipped, setFlipped] = useState<string | null>(null);
  const [flipping, setFlipping] = useState(false);
  const [subKey, setSubKey] = useState<string | null>(null);

  const handleFlip = (catKey: string) => {
    if (flipped || flipping) return;
    setFlipping(true);
    setTimeout(() => { setFlipped(catKey); setFlipping(false); }, 350);
  };

  const handleOptionClick = (optKey: string) => {
    if (SUB_CHOICES[optKey]) { setSubKey(optKey); }
    else { onChoose(flipped!, optKey); }
  };

  const handleSubClick = (choice: string) => { onChoose(flipped!, `${subKey}:${choice}`); };

  const options: UpgradeOption[] = flipped ? (data as any)[flipped] || [] : [];
  const subOptions = subKey ? SUB_CHOICES[subKey] : null;

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <h2 style={styles.title}>🎉 升级！选择强化方向</h2>
        <p style={styles.levelText}>Lv.{level} → Lv.{level + 1}</p>

        {!flipped ? (
          <div style={styles.cardsRow}>
            {CATEGORIES.map((cat) => (
              <div
                key={cat.key}
                style={{
                  ...styles.categoryCard,
                  borderColor: cat.color,
                  boxShadow: flipping ? `0 0 20px ${cat.glow}` : '0 4px 16px rgba(0,0,0,0.3)',
                  ...(flipping ? {} : {}),
                }}
                onClick={() => handleFlip(cat.key)}
              >
                <div style={styles.cardBack}>
                  <div style={styles.questionMark}>?</div>
                  <div style={{ ...styles.catName, color: cat.color }}>
                    {CATEGORY_ICONS[cat.key]} {CATEGORY_NAMES[cat.key]}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : subOptions ? (
          <div style={styles.flippedArea}>
            <div style={styles.flippedLabel}>⚡ 选择强化方向</div>
            <div style={styles.optionsRow}>
              {subOptions.map((so) => (
                <div key={so.key} style={styles.optionCard} onClick={() => handleSubClick(so.key)}>
                  <div style={styles.optIcon}>{so.icon}</div>
                  <div style={styles.optName}>{so.name}</div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={styles.flippedArea}>
            <div style={styles.flippedLabel}>
              {CATEGORY_ICONS[flipped]} {CATEGORY_NAMES[flipped]}
            </div>
            <div style={styles.optionsRow}>
              {options.map((opt) => (
                <div
                  key={opt.key}
                  style={styles.optionCard}
                  onClick={() => handleOptionClick(opt.key)}
                >
                  <div style={styles.optIcon}>{opt.icon}</div>
                  <div style={styles.optName}>{opt.name}</div>
                  {opt.level !== undefined && opt.level > 0 && (
                    <div style={styles.optLevel}>Lv.{opt.level} → Lv.{opt.level + 1}</div>
                  )}
                  <div style={styles.optDesc}>{opt.desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p style={styles.footer}>
          {!flipped ? '点击卡片选择分类' : '选择一个升级项'}
        </p>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'absolute', inset: 0,
    display: 'flex', justifyContent: 'center', alignItems: 'center',
    background: 'rgba(0,0,0,0.72)', zIndex: 20, borderRadius: 4,
  },
  modal: {
    background: '#16213e', border: '2px solid #0f3460', borderRadius: 16,
    padding: '20px 28px', maxWidth: 650,
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
    boxShadow: '0 8px 40px rgba(0,0,0,0.8)',
    transition: 'all 0.3s',
  },
  title: { color: '#ffd700', fontSize: 24, margin: 0, textAlign: 'center' },
  levelText: { color: '#4fc3f7', fontSize: 16, margin: 0 },
  cardsRow: { display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' },
  categoryCard: {
    width: 160, height: 140,
    background: '#1a1a2e', border: '2px solid #0f3460', borderRadius: 14,
    display: 'flex', justifyContent: 'center', alignItems: 'center',
    cursor: 'pointer', transition: 'transform 0.3s, box-shadow 0.3s, border-color 0.3s',
  },
  cardBack: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
  },
  questionMark: {
    fontSize: 42, fontWeight: 'bold', color: '#555',
  },
  catName: {
    fontSize: 15, fontWeight: 'bold',
  },
  flippedArea: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
  },
  flippedLabel: {
    fontSize: 20, fontWeight: 'bold', color: '#fff',
    padding: 6, borderBottom: '2px solid #0f3460',
  },
  optionsRow: { display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center' },
  optionCard: {
    background: '#1a1a2e', border: '2px solid #0f3460', borderRadius: 12,
    padding: 14, minWidth: 150, flex: 1,
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
    cursor: 'pointer', transition: 'border-color 0.2s',
  },
  optIcon: { fontSize: 34 },
  optName: { color: '#fff', fontSize: 15, fontWeight: 'bold', margin: 0 },
  optLevel: { color: '#4fc3f7', fontSize: 12 },
  optDesc: { color: '#888', fontSize: 11, textAlign: 'center', margin: 0 },
  backBtn: {
    background: 'transparent', border: '1px solid #555', color: '#888',
    padding: '4px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12,
  },
  footer: { color: '#555', fontSize: 12, margin: 0, marginTop: 4 },
};
