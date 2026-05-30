// ============================================================
//  坦克大战 — 子弹（含技能 + 追踪弹）
// ============================================================

import { Direction } from './types';
import {
  BULLET_SIZE,
  BULLET_SPEED,
  GAME_W,
  GAME_H,
} from './constants';

export interface BulletSkillData {
  ricochetCount: number;
  ricochetMax: number;
  ricochetDamagePct: number;
  explosiveRadius: number;
  pierceCount: number;
  pierceMax: number;
  pierceDamagePct: number;
}

export class Bullet {
  x: number;
  y: number;
  dir: Direction;
  owner: 'player' | 'enemy';
  damage: number;
  w = BULLET_SIZE;
  h = BULLET_SIZE;
  alive = true;

  // 弹射
  ricochetCount = 0;
  ricochetMax = 0;
  ricochetDamagePct = 60;

  // 爆炸
  explosiveRadius = 0;

  // 穿透
  pierceCount = 0;
  pierceMax = 0;
  pierceDamagePct = 50;

  private trail: { x: number; y: number }[] = [];

  constructor(
    x: number,
    y: number,
    dir: Direction,
    owner: 'player' | 'enemy',
    damage: number,
    _skills?: any,
    weaponLevels?: Record<string, number>
  ) {
    this.x = x - BULLET_SIZE / 2;
    this.y = y - BULLET_SIZE / 2;
    this.dir = dir;
    this.owner = owner;
    this.damage = damage;

    if (owner === 'player') {
      // 武器升级：穿透
      const pierceLv = weaponLevels?.pierce || 0;
      if (pierceLv > 0) {
        this.pierceMax = Math.ceil(pierceLv / 2);
        this.pierceDamagePct = 60;
      }
      // 武器升级：反弹
      const ricLv = weaponLevels?.ricochet || 0;
      if (ricLv > 0) {
        this.ricochetMax = Math.ceil(ricLv / 2);
        this.ricochetDamagePct = 70;
      }
      // 武器升级：爆炸
      const expLv = weaponLevels?.explosive || 0;
      if (expLv > 0) {
        this.explosiveRadius = 24 + Math.floor(expLv / 2) * 8;
      }
    }
  }

  update(_enemies?: any[]): void {
    const dx = [0, 1, 0, -1][this.dir];
    const dy = [-1, 0, 1, 0][this.dir];

    this.trail.push({ x: this.cx, y: this.cy });
    if (this.trail.length > 4) this.trail.shift();

    this.x += dx * BULLET_SPEED;
    this.y += dy * BULLET_SPEED;

    if (this.x < 0 || this.x > GAME_W - this.w || this.y < 0 || this.y > GAME_H - this.h) {
      if (this.ricochetMax > 0 && this.ricochetCount < this.ricochetMax) {
        this.reflect();
        this.x = Math.max(0, Math.min(GAME_W - this.w, this.x));
        this.y = Math.max(0, Math.min(GAME_H - this.h, this.y));
        return;
      }
      this.alive = false;
    }
  }

  get cx(): number { return this.x + this.w / 2; }
  get cy(): number { return this.y + this.h / 2; }

  reflect(): void {
    if (this.ricochetCount >= this.ricochetMax) {
      this.alive = false;
      return;
    }
    this.ricochetCount++;
    this.dir = ((this.dir + 2) % 4) as unknown as Direction;
    this.damage = Math.max(1, Math.floor(this.damage * this.ricochetDamagePct / 100));
  }

  applyPierceDamage(): void {
    if (this.pierceCount >= this.pierceMax) {
      this.alive = false;
      return;
    }
    this.pierceCount++;
    this.damage = Math.max(1, Math.floor(this.damage * this.pierceDamagePct / 100));
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // 弹射子弹
    if (this.ricochetCount > 0) {
      ctx.shadowColor = '#00ccff';
      ctx.shadowBlur = 10;
    } else if (this.explosiveRadius > 0) {
      ctx.shadowColor = '#ff6600';
      ctx.shadowBlur = 8;
    } else {
      ctx.shadowColor = this.owner === 'player' ? '#ffd700' : '#ff6b6b';
      ctx.shadowBlur = 6;
    }

    ctx.fillStyle = this.owner === 'player' ? '#ffd700' : '#ff6b6b';
    ctx.fillRect(this.x, this.y, this.w, this.h);
    ctx.shadowBlur = 0;
  }
}
