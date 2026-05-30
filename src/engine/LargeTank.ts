// ============================================================
//  坦克大战 — 大型远程坦克（激光 + 死亡分身）
// ============================================================

import { Direction } from './types';
import type { GameMap, ThemeConfig, Difficulty as DifficultyType } from './types';
import {
  LARGE_TANK_SIZE,
  LARGE_TANK_SPEED,
  LARGE_TANK_PURSUIT_SPEED,
  LARGE_TANK_SHOOT_INTERVAL,
  LARGE_TANK_MIN_RANGE,
  LARGE_TANK_MAX_RANGE,
  GAME_W, GAME_H,
  DIFFICULTY_CONFIGS,
} from './constants';
import { Tank } from './Tank';
import { collidesWithMap } from './collision';

const LASER_WIDTH = 56;   // 2 格粗度（匹配坦克尺寸）
const LASER_LENGTH = 180; // 约 6 格射程
const LASER_DURATION = 20; // 激光持续帧数

export class LargeTank {
  x: number;
  y: number;
  w = LARGE_TANK_SIZE;
  h = LARGE_TANK_SIZE;
  dir: Direction = Direction.DOWN;
  alive = true;
  flash = 0;

  hp: number;
  maxHp: number;
  shootCooldown = 0;

  hpDoubleTimer = 0;
  hpDoubleTime: number;
  hpDoubled = false;

  pursuitTimer = 0;
  speedBoost: boolean;

  originalSpawnX: number;
  originalSpawnY: number;

  // 激光
  laserActive = false;
  laserTimer = 0;
  laserDir: Direction = Direction.DOWN;
  laserEndX = 0;
  laserEndY = 0;

  private aiTimer = 30;
  private onDeath: () => void;

  constructor(
    spawnX: number,
    spawnY: number,
    difficulty: DifficultyType,
    playerMaxHp: number,
    onDeath: () => void
  ) {
    this.x = spawnX;
    this.y = spawnY;
    this.originalSpawnX = spawnX;
    this.originalSpawnY = spawnY;
    this.onDeath = onDeath;

    const cfg = DIFFICULTY_CONFIGS[difficulty];
    this.maxHp = Math.max(3, Math.floor(playerMaxHp * cfg.largeTankHpMultiplier));
    this.hp = this.maxHp;
    this.hpDoubleTime = cfg.largeTankHpDoubleTime * 60;
    this.speedBoost = cfg.largeTankSpeedBoost;
  }

  get cx(): number { return this.x + this.w / 2; }
  get cy(): number { return this.y + this.h / 2; }

  update(map: GameMap, tanks: Tank[], player: Tank): void {
    if (!this.alive) return;

    this.shootCooldown--;
    if (this.flash > 0) this.flash--;
    this.aiTimer--;
    this.hpDoubleTimer++;

    if (this.laserActive) {
      this.laserTimer--;
      if (this.laserTimer <= 0) { this.laserActive = false; }
    }

    // HP 翻倍
    if (!this.hpDoubled && this.hpDoubleTimer >= this.hpDoubleTime) {
      this.hpDoubled = true;
      this.maxHp *= 2;
      this.hp = this.maxHp;
    }

    if (!player.alive) return;

    const dist = Math.hypot(this.cx - player.cx, this.cy - player.cy);
    const pursuit = this.pursuitTimer > 0;

    // 智能距离 AI：优先移动至射程内
    if (this.aiTimer <= 0) {
      this.aiTimer = 15 + Math.floor(Math.random() * 20);
      const optimalRange = LARGE_TANK_MAX_RANGE * 0.7;
      if (pursuit || dist > LARGE_TANK_MAX_RANGE) {
        // 太远：靠近玩家
        this.moveToward(player.cx, player.cy);
      } else if (dist < LARGE_TANK_MIN_RANGE) {
        // 太近：后退
        this.moveAway(player.cx, player.cy);
      } else if (dist > optimalRange) {
        // 稍远但仍可攻击：靠近
        this.moveToward(player.cx, player.cy);
      } else {
        // 最佳射程内：侧移周旋
        const side = Math.random() < 0.5 ? [Direction.UP, Direction.DOWN] : [Direction.LEFT, Direction.RIGHT];
        this.dir = side[Math.floor(Math.random() * side.length)];
      }
    }

    const speed = pursuit ? (this.speedBoost ? LARGE_TANK_PURSUIT_SPEED + 0.2 : LARGE_TANK_PURSUIT_SPEED) : LARGE_TANK_SPEED;
    const moved = this.tryMove(this.dir, speed, map, tanks);
    if (!moved) {
      const dirs = [Direction.UP, Direction.DOWN, Direction.LEFT, Direction.RIGHT].filter(d => d !== this.dir);
      this.dir = dirs[Math.floor(Math.random() * dirs.length)];
    }

    // 激光射击
    if (this.shootCooldown <= 0 && dist <= LARGE_TANK_MAX_RANGE + 100) {
      this.fireLaser(player);
      this.shootCooldown = LARGE_TANK_SHOOT_INTERVAL;
    }

    if (this.pursuitTimer > 0) this.pursuitTimer--;
  }

  /** 激光碰撞检测：玩家是否在激光路径上 */
  checkLaserHit(player: Tank): boolean {
    if (!this.laserActive) return false;
    const px = player.cx, py = player.cy;
    const lx = this.cx, ly = this.cy;
    const dx = this.laserEndX - lx;
    const dy = this.laserEndY - ly;
    const len = Math.hypot(dx, dy);
    if (len === 0) return false;

    // 点到线段距离
    const t = Math.max(0, Math.min(1, ((px - lx) * dx + (py - ly) * dy) / (len * len)));
    const closestX = lx + t * dx;
    const closestY = ly + t * dy;
    const dist = Math.hypot(px - closestX, py - closestY);
    return dist < LASER_WIDTH / 2 + Tank.prototype.w / 2;
  }

  /** 发射激光（朝玩家方向） */
  private fireLaser(player: Tank): void {
    const dx = player.cx - this.cx;
    const dy = player.cy - this.cy;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return;

    const ux = dx / dist, uy = dy / dist;
    this.laserEndX = this.cx + ux * LASER_LENGTH;
    this.laserEndY = this.cy + uy * LASER_LENGTH;

    if (Math.abs(dx) > Math.abs(dy)) {
      this.laserDir = dx > 0 ? Direction.RIGHT : Direction.LEFT;
    } else {
      this.laserDir = dy > 0 ? Direction.DOWN : Direction.UP;
    }

    this.laserActive = true;
    this.laserTimer = LASER_DURATION;
  }

  private moveToward(tx: number, ty: number): void {
    const dx = tx - this.cx, dy = ty - this.cy;
    this.dir = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? Direction.RIGHT : Direction.LEFT)
      : (dy > 0 ? Direction.DOWN : Direction.UP);
  }

  private moveAway(tx: number, ty: number): void {
    const dx = tx - this.cx, dy = ty - this.cy;
    this.dir = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? Direction.LEFT : Direction.RIGHT)
      : (dy > 0 ? Direction.UP : Direction.DOWN);
  }

  private tryMove(dir: Direction, speed: number, map: GameMap, tanks: Tank[]): boolean {
    const tbl = [0, 1, 0, -1], tbr = [-1, 0, 1, 0];
    const newX = this.x + tbl[dir] * speed;
    const newY = this.y + tbr[dir] * speed;
    if (newX < 0 || newX > GAME_W - this.w || newY < 0 || newY > GAME_H - this.h) return false;
    if (collidesWithMap({ x: newX, y: newY, w: this.w, h: this.h }, map)) return false;
    for (const t of tanks) {
      if (!t.alive) continue;
      if (newX < t.x + t.w && newX + this.w > t.x && newY < t.y + t.h && newY + this.h > t.y) return false;
    }
    this.x = newX; this.y = newY;
    return true;
  }

  takeDamage(dmg: number): boolean {
    this.hp -= dmg;
    if (this.hp <= 0) {
      this.alive = false;
      this.onDeath(); // 触发死亡分身
      return true;
    }
    this.flash = 10;
    return false;
  }

  draw(ctx: CanvasRenderingContext2D, frameCount: number, theme: ThemeConfig): void {
    if (!this.alive) return;
    if (this.flash > 0 && Math.floor(this.flash / 3) % 2 === 0) return;

    const cx = this.cx, cy = this.cy, hw = this.w / 2, hh = this.h / 2;

    // 激光绘制
    if (this.laserActive) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,30,0,0.9)';
      ctx.lineWidth = LASER_WIDTH;
      ctx.shadowColor = '#ff0000';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(this.laserEndX, this.laserEndY);
      ctx.stroke();
      // 内芯亮白
      ctx.strokeStyle = 'rgba(255,200,100,0.6)';
      ctx.lineWidth = LASER_WIDTH * 0.4;
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.dir * (Math.PI / 2));

    // 脉冲红光
    const pa = (this.hpDoubled ? 0.18 : 0.08) + 0.04 * Math.sin(frameCount * 0.1);
    const pg = ctx.createRadialGradient(0, 0, 8, 0, 0, hw + 10);
    pg.addColorStop(0, `rgba(255,30,0,${pa})`); pg.addColorStop(1, 'rgba(255,30,0,0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(0, 0, hw + 10, 0, Math.PI * 2); ctx.fill();

    // 履带
    ctx.fillStyle = theme.enemyTrack;
    ctx.fillRect(-hw, -hh, this.w, 8); ctx.fillRect(-hw, hh - 8, this.w, 8);
    ctx.strokeStyle = '#3a1a1a'; ctx.lineWidth = 1.5;
    for (let i = -hw + 5; i < hw - 4; i += 6) {
      ctx.beginPath(); ctx.moveTo(i, -hh + 2); ctx.lineTo(i, -hh + 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, hh - 7); ctx.lineTo(i, hh - 2); ctx.stroke();
    }

    // 主体
    ctx.fillStyle = this.hpDoubled ? '#6a2020' : theme.enemyBody;
    const bw = this.w - 12, bh = this.h - 16;
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    ctx.fillStyle = theme.enemyHighlight; ctx.globalAlpha = 0.3;
    ctx.fillRect(-bw / 2 + 4, -bh / 2 + 4, bw - 8, 4);
    if (this.hpDoubled) { ctx.fillStyle = 'rgba(255,50,0,0.4)'; ctx.fillRect(-bw / 2 + 2, bh / 2 - 6, bw - 4, 3); }
    ctx.globalAlpha = 1;

    // 骷髅
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -2, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(-4, -6, 3, 3); ctx.fillRect(2, -6, 3, 3);

    // 炮塔（激光器造型）
    ctx.fillStyle = theme.enemyTurret; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff3300'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = theme.enemyTurret;
    ctx.fillRect(-6, -hh + 4, 12, hh - 8);
    ctx.fillStyle = '#ff4400'; ctx.fillRect(-5, -hh + 2, 10, 4);

    ctx.restore();

    // HP 条
    const barW = this.w + 8, barH = 6, barX = this.x - 4, barY = this.y - 10;
    const hpRatio = this.hp / this.maxHp;
    ctx.fillStyle = '#333'; ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = this.hpDoubled ? '#ff4444' : '#ff6600';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barW, barH);
    if (this.hpDoubled) {
      ctx.fillStyle = '#ff0'; ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center';
      ctx.fillText('⚡', cx, barY - 4);
    }
  }
}
