// ============================================================
//  坦克大战 — 特殊技能管理器
// ============================================================

import { SpecialSkillType } from './types';
import type { SpecialSkillType as SpecialSkillTypeType } from './types';
import { Tank } from './Tank';
import { SoundManager } from './SoundManager';
import { collidesWithMap } from './collision';
import type { GameMap } from './types';
import {
  GAME_W, GAME_H, TANK_SIZE,
  getSpecialSkillCooldownFrames,
  getCloneOrHomingCount,
  getInvisibilityTriggerFrames,
  getInvisibilityDurationFrames,
  getIceSlowPct,
} from './constants';

interface MineData {
  x: number;
  y: number;
  size: number;
  alive: boolean;
  pulseTimer: number;
}

export class SpecialSkillManager {
  private player: Tank;
  private tanks: Tank[];
  private map: GameMap;
  private sound: SoundManager;

  mines: MineData[] = [];

  // 分身
  private cloneCooldown = 0;
  private cloneSelectionCount = 0;
  private cloneCooldownBoosts = 0;  // 选择"缩减冷却"的次数
  private cloneLifetimes: Map<Tank, number> = new Map(); // 分身 → 剩余帧数

  // 瞬移 — 充能系统：每 10 秒 1 次，可堆叠，上限 6
  private teleportCharges = 0;
  private teleportChargeTimer = 0;
  private teleportMaxCharges = 6;
  private teleportSelectionCount = 0;

  // 隐身
  private invisTriggerCooldown = 0;
  private invisDurationTimer = 0;
  private isInvisible = false;
  private invisSelectionCount = 0;

  // 地雷
  private mineCooldown = 0;
  private mineSelectionCount = 0;

  // 冰封
  private iceSlowCooldown = 0;
  private iceSlowSelectionCount = 0;
  private iceSlowBoostCount = 0;

  constructor(
    player: Tank,
    tanks: Tank[],
    _bullets: any,
    map: GameMap,
    sound: SoundManager
  ) {
    this.player = player;
    this.tanks = tanks;
    this.map = map;
    this.sound = sound;
    this.resetCooldowns();
  }

  private resetCooldowns(): void {
    this.cloneCooldown = 60;
    this.teleportCharges = 0;
    this.teleportChargeTimer = 0;
    this.invisTriggerCooldown = 120;
    this.invisDurationTimer = 0;
    this.isInvisible = false;
    this.mineCooldown = 90;
    this.iceSlowCooldown = 120;
  }

  setPlayer(p: Tank): void {
    this.player = p;
    this.resetCooldowns();
  }

  setTanks(t: Tank[]): void {
    this.tanks = t;
  }

  update(_frameCount: number): void {
    if (!this.player.alive) return;

    // === 分身 ===
    if (this.cloneSelectionCount > 0) {
      this.cloneCooldown--;
      if (this.cloneCooldown <= 0) {
        this.spawnClones();
        const cd = getSpecialSkillCooldownFrames(this.cloneSelectionCount, 12);
        this.cloneCooldown = cd;
      }
    }

    // === 隐身 ===
    if (this.invisSelectionCount > 0) {
      if (this.isInvisible) {
        this.invisDurationTimer--;
        if (this.invisDurationTimer <= 0) {
          this.isInvisible = false;
          this.invisTriggerCooldown = getInvisibilityTriggerFrames(this.invisSelectionCount);
        }
      } else {
        this.invisTriggerCooldown--;
        if (this.invisTriggerCooldown <= 0) {
          this.isInvisible = true;
          this.invisDurationTimer = getInvisibilityDurationFrames(this.invisSelectionCount);
        }
      }
    }

    // === 地雷 ===
    if (this.mineSelectionCount > 0) {
      this.mineCooldown--;
      if (this.mineCooldown <= 0) {
        this.placeMine();
        const cd = getSpecialSkillCooldownFrames(this.mineSelectionCount, 10);
        this.mineCooldown = cd;
      }
    }

    // === 冰封 ===
    if (this.iceSlowSelectionCount > 0) {
      this.iceSlowCooldown--;
      if (this.iceSlowCooldown <= 0) {
        this.triggerIceSlow();
        const cd = getSpecialSkillCooldownFrames(this.iceSlowSelectionCount, 10);
        this.iceSlowCooldown = cd;
      }
    }

    // === 瞬移充能 ===
    if (this.teleportSelectionCount > 0) {
      this.teleportChargeTimer--;
      if (this.teleportChargeTimer <= 0) {
        if (this.teleportCharges < this.teleportMaxCharges) {
          this.teleportCharges++;
        }
        this.teleportChargeTimer = 10 * 60; // 每 10 秒充能 1 次
      }
    }

    // 更新地雷脉冲
    for (const m of this.mines) {
      if (m.alive) m.pulseTimer++;
    }

    // 分身过期处理
    for (const [clone, remaining] of this.cloneLifetimes) {
      if (clone.alive) {
        const newRemaining = remaining - 1;
        if (newRemaining <= 0) {
          clone.alive = false;
        }
        this.cloneLifetimes.set(clone, newRemaining);
      }
    }
    // 清理已死亡分身的记录
    for (const [clone] of this.cloneLifetimes) {
      if (!clone.alive) this.cloneLifetimes.delete(clone);
    }
  }

  /** 玩家受伤时调用（瞬移检查），返回是否触发瞬移 */
  onPlayerDamage(): boolean {
    if (this.teleportSelectionCount === 0) return false;
    if (this.teleportCharges <= 0) return false;

    const safePos = this.findSafePosition();
    if (!safePos) return false;

    this.player.x = safePos.x;
    this.player.y = safePos.y;
    this.teleportCharges--;
    this.sound.playTeleport();
    return true;
  }

  isPlayerInvisibleNow(): boolean {
    return this.isInvisible;
  }

  /** 注册技能选择 */
  onSkillChosen(type: SpecialSkillTypeType): void {
    switch (type) {
      case SpecialSkillType.CLONE:
        this.cloneSelectionCount++;
        break;
      case SpecialSkillType.TELEPORT:
        this.teleportSelectionCount++;
        this.teleportCharges++; // 首次立即获得 1 次
        this.teleportChargeTimer = 10 * 60;
        break;
      case SpecialSkillType.INVISIBILITY:
        this.invisSelectionCount++;
        break;
      case SpecialSkillType.MINE:
        this.mineSelectionCount++;
        break;
      case SpecialSkillType.ICE_SLOW:
        this.iceSlowSelectionCount++;
        break;
    }
  }

  /** 冰封冷却方向强化 */
  onIceSlowCooldownBoost(): void {
    this.iceSlowSelectionCount++;
  }

  /** 冰封减速方向强化 */
  onIceSlowSlowBoost(): void {
    this.iceSlowBoostCount++;
  }

  /** 分身冷却方向强化 */
  onCloneCooldownBoost(): void {
    this.cloneSelectionCount++;
    this.cloneCooldownBoosts++;
  }

  /** 分身数量方向强化 */
  private cloneCountExtra = 0;
  onCloneCountBoost(): void {
    this.cloneCountExtra++;
  }

  // ====== 内部实现 ======

  /** 分身持续时间：初始 10s，每次缩减冷却 -0.9s，最低 3s */
  private getCloneLifetimeFrames(): number {
    const base = 10 * 60; // 10 秒
    const reduction = this.cloneCooldownBoosts * 0.9 * 60;
    return Math.max(3 * 60, Math.round(base - reduction));
  }

  private spawnClones(): void {
    const count = getCloneOrHomingCount(this.cloneSelectionCount) + this.cloneCountExtra;
    const lifetime = this.getCloneLifetimeFrames();
    for (let i = 0; i < count; i++) {
      const clone = new Tank(
        this.player.x + (Math.random() - 0.5) * 40,
        this.player.y + (Math.random() - 0.5) * 40,
        this.player.dir,
        false
      );
      clone.isClone = true;
      clone.hp = 1;
      clone.maxHp = 1;
      clone.attack = 1;
      clone.flash = 15;
      this.tanks.push(clone);
      this.cloneLifetimes.set(clone, lifetime);
    }
    this.sound.playCloneSpawn();
  }

  private placeMine(): void {
    const mine: MineData = {
      x: this.player.cx,
      y: this.player.cy,
      size: 8,
      alive: true,
      pulseTimer: 0,
    };
    this.mines.push(mine);
    this.sound.playMinePlace();
  }

  private triggerIceSlow(): void {
    const slowPct = getIceSlowPct(this.iceSlowBoostCount);
    const slowFactor = 1 - slowPct / 100; // e.g. 50% -> 0.5

    for (const t of this.tanks) {
      if (!t.alive || t.isPlayer || (t as any).isClone) continue;
      t.slowTimer = 180; // 3 秒
      t.slowFactor = slowFactor;
    }
    this.sound.playIceSlow();
  }

  private findSafePosition(): { x: number; y: number } | null {
    const enemies = this.tanks.filter(t => t.alive && !t.isPlayer && !(t as any).isClone);
    for (let attempt = 0; attempt < 30; attempt++) {
      const nx = Math.random() * (GAME_W - TANK_SIZE);
      const ny = Math.random() * (GAME_H - TANK_SIZE);

      // 检查墙壁碰撞
      if (collidesWithMap({ x: nx, y: ny, w: TANK_SIZE, h: TANK_SIZE }, this.map)) continue;

      // 检查距离所有敌人至少 120px
      let tooClose = false;
      for (const e of enemies) {
        if (!e.alive) continue;
        const dist = Math.hypot(e.cx - (nx + TANK_SIZE / 2), e.cy - (ny + TANK_SIZE / 2));
        if (dist < 120) { tooClose = true; break; }
      }
      if (tooClose) continue;

      return { x: nx, y: ny };
    }
    return null;
  }
}
