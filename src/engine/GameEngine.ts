// ============================================================
//  坦克大战 — 游戏引擎（无尽模式）
// ============================================================

import type { GameState, KeysPressed, Difficulty as DifficultyType } from './types';
import { Direction, Difficulty } from './types';
import type { ThemeConfig } from './types';
import {
  CELL, COLS, ROWS, TANK_SIZE,
  GAME_W, GAME_H,
  PLAYER_SPAWN_COL, PLAYER_SPAWN_ROW,
  getSpawnInterval, getMaxAliveEnemies,
  getKillExpProgress, getKillExpNeeded, getLevelFromKills,
  createDefaultSkills,
  getEnemyHp, getEnemySpeedMultiplier,
  getRegenHeal,
  DIFFICULTY_CONFIGS,
  PLAYER_INITIAL_HP, PLAYER_INITIAL_ATTACK,
  LARGE_TANK_WARNING_DURATION,
  LARGE_TANK_RESPAWN_LEVEL_INTERVAL,
  BASIC_POOL, WEAPON_POOL, SPECIAL_POOL, pickWeightedOptions,
} from './constants';
import { createMap } from './map';
import { Tank } from './Tank';
import { Bullet } from './Bullet';
import { Explosion, MeleeEffect, ExplosiveEffect } from './Explosion';
import { updateEnemyAI, trySpawnEnemy, checkMeleeAttack, updateCloneAI, ENEMY_SPAWN_POSITIONS } from './enemyAI';
import { SoundManager } from './SoundManager';
import { LargeTank } from './LargeTank';
import { SpecialSkillManager } from './SpecialSkillManager';

type StateCallback = (state: GameState) => void;

export class GameEngine {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  theme: ThemeConfig;
  difficulty: DifficultyType;
  sound: SoundManager;

  map = createMap();
  tanks: Tank[] = [];
  bullets: Bullet[] = [];
  explosions: Explosion[] = [];
  meleeEffects: MeleeEffect[] = [];
  explosiveEffects: ExplosiveEffect[] = [];

  player: Tank;
  keys: KeysPressed = {
    ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false,
    w: false, s: false, a: false, d: false,
    ' ': false,
  };
  lastShootKey = false;

  score = 0;
  kills = 0;
  playerLevel = 0;
  hpChoiceCount = 0;
  enemiesSpawned = 0;
  spawnTimer = 60;
  paused = false;
  gameOver = false;
  upgrading = false;
  showFlipCards = false;
  flipData: import('./types').FlipCardData | null = null;
  gameTime = 0;

  // 武器升级等级 & 已选记录
  weaponLevels: Record<string, number> = {};
  selectedKeys: string[] = [];
  specialPickCount = 0;
  reducedLevelUps = 0;
  permanentKillReduction = 0; // 死神契约永久减免

  // 大型坦克
  largeTank: LargeTank | null = null;
  largeTankSpawnTimer = 0;
  largeTankWarningTimer = 0;
  largeTankWarningVisible = false;
  largeTankWarningX = 0;
  largeTankWarningY = 0;
  lastPlayerLevelForRespawn = 0;
  pendingLargeTankRespawn = false;
  largeTankSpawnRetries = 0; // 出生被挡的重试计数

  // 特殊技能管理器
  skillManager: SpecialSkillManager;

  // 地雷
  mines: { x: number; y: number; size: number; alive: boolean; pulseTimer: number }[] = [];
  // 战场残骸
  wreckages: { x: number; y: number; timer: number }[] = [];

  frameCount = 0;
  lastTime = 0;
  accumulator = 0;
  readonly tickRate = 1000 / 60;
  running = false;
  rafId = 0;

  onStateChange: StateCallback | null = null;
  onUpgradeChoice: ((choices: any) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, theme: ThemeConfig, difficulty: DifficultyType = Difficulty.NORMAL) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.canvas.width = GAME_W;
    this.canvas.height = GAME_H;
    this.theme = theme;
    this.difficulty = difficulty;
    this.sound = new SoundManager();
    this.skillManager = new SpecialSkillManager(
      null as any, this.tanks, this.bullets, this.map, this.sound
    );

    this.player = this.createPlayer();
    this.init();
  }

  private createPlayer(): Tank {
    const t = new Tank(
      PLAYER_SPAWN_COL * CELL + (CELL - TANK_SIZE) / 2,
      PLAYER_SPAWN_ROW * CELL + (CELL - TANK_SIZE) / 2,
      Direction.UP, true
    );
    t.skills = createDefaultSkills();
    t.maxHp = PLAYER_INITIAL_HP;
    t.hp = PLAYER_INITIAL_HP;
    t.attack = PLAYER_INITIAL_ATTACK;
    return t;
  }

  init(): void {
    this.map = createMap(this.theme.id);
    this.tanks = [];
    this.bullets = [];
    this.explosions = [];
    this.meleeEffects = [];
    this.explosiveEffects = [];
    this.mines = [];
    this.wreckages = [];
    this.score = 0;
    this.kills = 0;
    this.playerLevel = 0;
    this.hpChoiceCount = 0;
    this.enemiesSpawned = 0;
    this.spawnTimer = 60;
    this.gameOver = false;
    this.upgrading = false;
    this.showFlipCards = false;
    this.flipData = null;
    this.paused = false;
    this.weaponLevels = {};
    this.selectedKeys = [];
    this.specialPickCount = 0;
    this.reducedLevelUps = 0;
    this.permanentKillReduction = 0;
    this.gameTime = 0;
    this.frameCount = 0;
    this.lastTime = 0;
    this.accumulator = 0;

    // 大型坦克重置
    this.largeTank = null;
    this.largeTankSpawnTimer = DIFFICULTY_CONFIGS[this.difficulty].largeTankSpawnInterval * 60;
    this.largeTankWarningVisible = false;
    this.largeTankWarningTimer = 0;
    this.lastPlayerLevelForRespawn = 0;
    this.pendingLargeTankRespawn = false;
    this.largeTankSpawnRetries = 0;

    this.player = this.createPlayer();
    this.tanks.push(this.player);

    // 重新初始化 skillManager
    this.skillManager.setPlayer(this.player);
    this.skillManager.setTanks(this.tanks);
    this.mines = this.skillManager.mines;

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    // 初始敌人使用固定出生点（确保字母砖墙完整）
    const fixedSpawns = [
      { col: 2, row: 12 },   // 左中
      { col: 29, row: 12 },  // 右中
      { col: 8, row: 2 },    // 左上
      { col: 23, row: 2 },   // 右上
      { col: 16, row: 20 },  // 中下
    ];
    for (let i = 0; i < Math.min(cfg.initialEnemyCount, fixedSpawns.length); i++) {
      this.spawnEnemyAt(fixedSpawns[i].col, fixedSpawns[i].row);
    }
    // 剩余用随机位置
    for (let i = fixedSpawns.length; i < cfg.initialEnemyCount; i++) {
      this.spawnEnemy();
    }

    this.emitState();
  }

  start(): void {
    this.running = true;
    this.lastTime = 0;
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.loop.bind(this));
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  private loop(timestamp: number): void {
    if (!this.running) return;
    if (!this.lastTime) this.lastTime = timestamp;
    const delta = timestamp - this.lastTime;
    this.lastTime = timestamp;

    this.accumulator += delta;
    while (this.accumulator >= this.tickRate) {
      this.update();
      this.accumulator -= this.tickRate;
    }

    this.draw();
    this.rafId = requestAnimationFrame(this.loop.bind(this));
  }

  private update(): void {
    this.frameCount++;

    // 更新特效
    for (const e of this.explosions) e.update();
    this.explosions = this.explosions.filter(e => !e.dead);
    for (const e of this.meleeEffects) e.update();
    this.meleeEffects = this.meleeEffects.filter(e => !e.dead);
    for (const e of this.explosiveEffects) e.update();
    this.explosiveEffects = this.explosiveEffects.filter(e => !e.dead);

    // 地雷脉冲动画
    for (const m of this.mines) {
      if (m.alive) m.pulseTimer++;
    }
    // 残骸计时
    for (const w of this.wreckages) w.timer--;
    this.wreckages = this.wreckages.filter(w => w.timer > 0);

    // 升级选择弹窗暂停（技能计时器也冻结）
    if (this.showFlipCards || this.upgrading) return;
    if (this.gameOver || this.paused) return;

    // 特殊技能管理器更新
    this.skillManager.update(this.frameCount);
    this.mines = this.skillManager.mines;

    // 计时
    this.gameTime += 1 / 60;

    // 同步武器等级到玩家坦克（双发检测用）
    (this.player as any).weaponLevels = this.weaponLevels;

    // 输入
    this.handleInput();
    this.player.update();

    // 敌人 AI + 近战
    const enemies = this.tanks.filter(t => !t.isPlayer && t.alive && !(t as any).isClone);
    const clones = this.tanks.filter(t => (t as any).isClone && t.alive);
    const isPlayerInvisible = this.skillManager.isPlayerInvisibleNow();
    const difficultyDamage = 1; // 近战伤害固定 1 点

    // ====== 残骸系统 ======
    for (const enemy of enemies) {
      const wc = (enemy as any)._wreckCount || 0;
      if (!enemy.alive || (enemy as any)._wreckUpgrading || wc >= 3) continue;

      // 找最近的残骸
      let nearestW: typeof this.wreckages[0] | null = null;
      let nearestDist = Infinity;
      for (const w of this.wreckages) {
        const d = Math.hypot(enemy.cx - w.x, enemy.cy - w.y);
        if (d < nearestDist) { nearestDist = d; nearestW = w; }
      }
      if (!nearestW) continue;

      const boosted = (enemy as any).boosted;
      const detectRange = boosted ? 160 : 96;
      const upgradeTime = boosted ? 30 : 60;

      if (nearestDist < 28) {
        // 触碰：开始升级
        (enemy as any)._wreckUpgrading = true;
        (enemy as any)._wreckTimer = upgradeTime;
        (enemy as any)._wreckAttracted = false;
      } else if (nearestDist < detectRange) {
        // 吸引范围内：朝残骸移动，且本帧跳过 AI（防止覆盖）
        (enemy as any)._wreckAttracted = true;
        enemy.dir = (Math.abs(nearestW.x - enemy.cx) > Math.abs(nearestW.y - enemy.cy))
          ? (nearestW.x > enemy.cx ? Direction.RIGHT : Direction.LEFT)
          : (nearestW.y > enemy.cy ? Direction.DOWN : Direction.UP);
        enemy.move(enemy.dir, this.map, this.tanks);
      } else {
        (enemy as any)._wreckAttracted = false;
      }
    }

    // 残骸升级计时
    for (const enemy of enemies) {
      if ((enemy as any)._wreckUpgrading) {
        (enemy as any)._wreckTimer--;
        if ((enemy as any)._wreckTimer <= 0) {
          (enemy as any)._wreckUpgrading = false;
          (enemy as any)._wreckCount = ((enemy as any)._wreckCount || 0) + 1;
          const pick = (['hp','speed','damage'] as const)[Math.floor(Math.random() * 3)];
          if (pick === 'hp') { enemy.maxHp *= 2; enemy.hp = enemy.maxHp; }
          else if (pick === 'speed') { (enemy as any).speedMult = ((enemy as any).speedMult || 1) * 2; }
          else { enemy.attack *= 2; }
          (enemy as any).boosted = true;
          if ((enemy as any)._wreckCount >= 3) (enemy as any)._bloodRed = true;
        }
        continue;
      }
    }

    // ====== 敌人 AI（被残骸吸引的跳过，避免覆盖移动） ======
    for (const enemy of enemies) {
      if ((enemy as any)._wreckUpgrading || (enemy as any)._wreckAttracted) continue;
      enemy.update();
      updateEnemyAI(enemy, this.map, this.tanks, this.player, isPlayerInvisible);

      // 隐身时敌人不会发动近战攻击
      if (!isPlayerInvisible) {
        const meleeDmg = checkMeleeAttack(enemy, this.player, difficultyDamage);
        if (meleeDmg > 0) {
          this.meleeEffects.push(new MeleeEffect(enemy.cx, enemy.cy));
          // 瞬移检查
          let teleported = false;
          teleported = this.skillManager.onPlayerDamage();
          if (!teleported) {
            this.sound.playPlayerHit();
            const killed = this.player.takeDamage(meleeDmg);
            if (killed) {
              this.gameOver = true;
              this.sound.playExplosion();
              this.emitState();
              return;
            }
          } else {
            this.sound.playTeleport();
          }
          this.emitState();
        }
      }
    }

    // 分身 AI
    for (const clone of clones) {
      clone.update();
      if ((clone as any).chasePlayer) {
        // 大坦克分裂分身：朝玩家移动
        const pdx = this.player.cx - clone.cx;
        const pdy = this.player.cy - clone.cy;
        clone.dir = Math.abs(pdx) > Math.abs(pdy)
          ? (pdx > 0 ? Direction.RIGHT : Direction.LEFT)
          : (pdy > 0 ? Direction.DOWN : Direction.UP);
        clone.move(clone.dir, this.map, this.tanks);
        // 碰撞自爆（炸玩家）
        const cdx = clone.cx - this.player.cx;
        const cdy = clone.cy - this.player.cy;
        if (Math.abs(cdx) < TANK_SIZE && Math.abs(cdy) < TANK_SIZE) {
          const isInvis = this.skillManager.isPlayerInvisibleNow();
          if (!isInvis) {
            const teleported = this.skillManager.onPlayerDamage();
            if (!teleported) {
              const killed = this.player.takeDamage(1);
              this.explosions.push(new Explosion(clone.cx, clone.cy, true));
              this.sound.playExplosion();
              clone.alive = false;
              if (killed) { this.gameOver = true; this.emitState(); return; }
            }
            this.emitState();
          } else {
            this.explosions.push(new Explosion(clone.cx, clone.cy, true));
            clone.alive = false;
          }
        }
      } else {
        // 玩家分身：追踪敌人
        updateCloneAI(clone, this.map, this.tanks, this.player);
        for (const enemy of enemies) {
          if (!enemy.alive) continue;
          const dx = clone.cx - enemy.cx;
          const dy = clone.cy - enemy.cy;
          if (Math.abs(dx) < TANK_SIZE && Math.abs(dy) < TANK_SIZE) {
            const dmg = clone.attack;
            const killed = enemy.takeDamage(dmg);
            this.explosions.push(new Explosion(clone.cx, clone.cy, true));
            this.sound.playExplosion();
            clone.alive = false;
            if (killed) {
              this.addKill(enemy.cx, enemy.cy);
            }
            break;
          }
        }
      }
    }

    // 生成敌人
    const minutes = Math.floor(this.gameTime / 60);
    const maxAlive = getMaxAliveEnemies(minutes);
    const currentAlive = enemies.length;

    if (currentAlive < maxAlive) {
      this.spawnTimer--;
      if (this.spawnTimer <= 0) {
        this.spawnEnemy();
        this.spawnTimer = getSpawnInterval(minutes);
      }
    }

    // 大型坦克逻辑（仅当玩家有特殊技能时）
    if (this.playerHasAnySpecialSkill()) {
      // 预警阶段
      if (this.largeTankWarningVisible) {
        this.largeTankWarningTimer--;
        if (this.largeTankWarningTimer <= 0) {
          this.largeTankWarningVisible = false;
          this.spawnLargeTank();
        }
      } else if (!this.largeTank || !this.largeTank.alive) {
        this.largeTankSpawnTimer--;
        if (this.largeTankSpawnTimer <= 0) {
          // 显示预警
          this.startLargeTankWarning();
        }
      }

      // 大型坦克更新
      if (this.largeTank && this.largeTank.alive) {
        this.largeTank.update(this.map, this.tanks, this.player);
        // 激光碰撞检测
        if (this.largeTank.checkLaserHit(this.player)) {
          // 隐身或瞬移规避
          const isInvis = this.skillManager.isPlayerInvisibleNow();
          if (!isInvis) {
            const teleported = this.skillManager.onPlayerDamage();
            if (!teleported) {
              const killed = this.player.takeDamage(1); // 激光 1 点伤害
              if (killed) {
                this.gameOver = true;
                this.sound.playExplosion();
                this.emitState();
                return;
              }
            }
            this.emitState();
          }
        }
      }
    }

    // 地雷碰撞检测
    const allEnemies = this.tanks.filter(t => !t.isPlayer && t.alive && !(t as any).isClone);
    for (const m of this.mines) {
      if (!m.alive) continue;
      for (const enemy of allEnemies) {
        if (!enemy.alive) continue;
        const dist = Math.hypot(m.x - enemy.cx, m.y - enemy.cy);
        if (dist < m.size + TANK_SIZE / 2) {
          const dmg = Math.ceil(this.player.attack * 1.5);
          const killed = enemy.takeDamage(dmg);
          m.alive = false;
          this.explosions.push(new Explosion(m.x, m.y));
          this.sound.playExplosion();
          if (killed) {
            this.addKill(enemy.cx, enemy.cy);
          }
          break;
        }
      }
    }

    // 子弹 & 碰撞
    this.updateBullets();
    this.emitState();
  }

  /** 检查玩家是否解锁了任意特殊技能 */
  private playerHasAnySpecialSkill(): boolean {
    if (!this.player.skills) return false;
    const special = this.player.skills.special;
    return Object.values(special).some((s: any) => s.level > 0);
  }

  /** 开始大型坦克预警（纯视觉：屏幕红光闪烁） */
  private startLargeTankWarning(): void {
    if (this.largeTankWarningVisible) return;
    if (this.largeTank && this.largeTank.alive) return;

    // 随机出生位置，clamp 到有效范围（大坦克 56px 需在 0..GAME-56 内）
    const shuffled = [...ENEMY_SPAWN_POSITIONS].sort(() => Math.random() - 0.5);
    const pos = shuffled[0];
    const rawX = pos.col * CELL + (CELL - 56) / 2;
    const rawY = pos.row * CELL + (CELL - 56) / 2;
    this.largeTankWarningX = Math.max(0, Math.min(GAME_W - 56, rawX));
    this.largeTankWarningY = Math.max(0, Math.min(GAME_H - 56, rawY));
    this.largeTankWarningTimer = LARGE_TANK_WARNING_DURATION;
    this.largeTankWarningVisible = true;
  }

  /** 生成大型坦克（使用预警时确定的随机位置） */
  private spawnLargeTank(): void {
    const sx = this.largeTankWarningX;
    const sy = this.largeTankWarningY;

    // 检查出生点是否被占用
    const blocked = this.tanks.some(
      t => t.alive && Math.abs(t.x - sx) < 80 && Math.abs(t.y - sy) < 80
    );

    if (blocked && this.largeTankSpawnRetries < 5) {
      this.largeTankSpawnRetries++;
      this.largeTankWarningTimer = 60; // 延后 1 秒
      this.largeTankWarningVisible = true;
      return;
    }

    // 超次或无障碍：强制生成
    this.largeTank = new LargeTank(sx, sy, this.difficulty, this.player.maxHp, () => {
      // 死亡分裂 3 个自爆分身，追踪玩家
      for (let i = 0; i < 3; i++) {
        const clone = new Tank(
          this.largeTank!.cx + (Math.random() - 0.5) * 40,
          this.largeTank!.cy + (Math.random() - 0.5) * 40,
          Direction.DOWN, false
        );
        clone.isClone = true;
        clone.hp = 1; clone.maxHp = 1; clone.attack = 1;
        clone.flash = 15;
        clone.aiTimer = 0; // 立即开始追击
        this.tanks.push(clone);
        // 标记为追踪玩家的分身
        (clone as any).chasePlayer = true;
      }
      this.sound.playCloneSpawn();
    });
    this.largeTankSpawnTimer = DIFFICULTY_CONFIGS[this.difficulty].largeTankSpawnInterval * 60;
    this.largeTankSpawnRetries = 0;
    this.sound.playLargeTankSpawn();
  }

  private handleInput(): void {
    if (!this.player.alive) return;

    if (this.keys.ArrowUp || this.keys.w) {
      this.player.move(Direction.UP, this.map, this.tanks);
    } else if (this.keys.ArrowDown || this.keys.s) {
      this.player.move(Direction.DOWN, this.map, this.tanks);
    } else if (this.keys.ArrowLeft || this.keys.a) {
      this.player.move(Direction.LEFT, this.map, this.tanks);
    } else if (this.keys.ArrowRight || this.keys.d) {
      this.player.move(Direction.RIGHT, this.map, this.tanks);
    }

    const shootNow = this.keys[' '];
    if (shootNow && !this.lastShootKey) {
      this.player.shoot(this.bullets);
      this.sound.playShoot();
    }
    this.lastShootKey = shootNow;
  }

  private updateBullets(): void {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.update();
      if (!b.alive) continue;

      const col = Math.floor((b.x + b.w / 2) / CELL);
      const row = Math.floor((b.y + b.h / 2) / CELL);

      // 子弹 vs 墙壁
      if (row >= 0 && row < ROWS && col >= 0 && col < COLS) {
        const cell = this.map[row][col];
        if (cell === 1) {
          // 反弹子弹可在砖墙上反弹
          if (b.ricochetMax > 0 && b.ricochetCount < b.ricochetMax) {
            b.reflect(); continue;
          }
          this.map[row][col] = 0;
          this.handleBulletExplosion(b);
          b.alive = false;
          continue;
        } else if (cell === 2) {
          if (b.ricochetMax > 0 && b.ricochetCount < b.ricochetMax) {
            b.reflect();
            continue;
          }
          this.handleBulletExplosion(b);
          b.alive = false;
          continue;
        }
      }

      // 子弹 vs 子弹
      for (const other of this.bullets) {
        if (other === b || !other.alive) continue;
        if (
          b.x < other.x + other.w && b.x + b.w > other.x &&
          b.y < other.y + other.h && b.y + b.h > other.y
        ) {
          b.alive = false;
          other.alive = false;
          this.explosions.push(new Explosion((b.x + b.w / 2), (b.y + b.h / 2)));
          break;
        }
      }

      if (!b.alive) continue;

      // 子弹 vs 大型坦克
      if (this.largeTank && this.largeTank.alive) {
        const lt = this.largeTank;
        if (
          b.x < lt.x + lt.w && b.x + b.w > lt.x &&
          b.y < lt.y + lt.h && b.y + b.h > lt.y
        ) {
          // 敌方子弹不伤害大型坦克
          if (b.owner === 'enemy') {
            // 敌方子弹命中玩家才算
          } else {
            this.handleBulletExplosion(b);
            const killed = lt.takeDamage(b.damage);
            if (killed) {
              this.explosions.push(new Explosion(lt.cx, lt.cy, true));
              this.sound.playEnemyDeath();
            } else {
              this.explosions.push(new Explosion(b.x + b.w / 2, b.y + b.h / 2));
            }
            b.alive = false;
            continue;
          }
        }
      }

      // 子弹 vs 坦克
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (b.owner === 'player' && t.isPlayer) continue;
        if (b.owner === 'enemy' && !t.isPlayer) continue;
        if (
          b.x < t.x + t.w && b.x + b.w > t.x &&
          b.y < t.y + t.h && b.y + b.h > t.y
        ) {
          const killed = t.takeDamage(b.damage);

          this.handleBulletExplosion(b);

          if (killed) {
            this.explosions.push(new Explosion(t.cx, t.cy, true));
            this.sound.playEnemyDeath();
            if (!t.isPlayer) {
              this.addKill(t.cx, t.cy);
            } else {
              this.gameOver = true;
              this.sound.playExplosion();
            }
          } else {
            this.explosions.push(new Explosion(b.x + b.w / 2, b.y + b.h / 2));
          }

          // 穿透
          if (b.owner === 'player' && !t.isPlayer && b.pierceMax > 0) {
            b.applyPierceDamage();
            if (!b.alive) break;
            continue;
          }

          // 反弹：碰到敌人也可反弹
          if (b.owner === 'player' && b.ricochetMax > 0 && b.ricochetCount < b.ricochetMax) {
            b.reflect();
            continue;
          }

          b.alive = false;
          break;
        }
      }
    }

    this.bullets = this.bullets.filter(b => b.alive);
  }

  private handleBulletExplosion(b: Bullet): void {
    if (b.explosiveRadius > 0) {
      this.explosiveEffects.push(new ExplosiveEffect(b.cx, b.cy, b.explosiveRadius));
      this.sound.playExplosion();
      const dmgPct = this.player.skills
        ? Math.min(100, 40 + (this.player.skills.explosive.level - 1) * 10)
        : 100;
      const aoeDmg = Math.max(1, Math.floor(b.damage * dmgPct / 100));
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (b.owner === 'player' && t.isPlayer) continue;
        const dist = Math.hypot(t.cx - b.cx, t.cy - b.cy);
        if (dist <= b.explosiveRadius) {
          const killed = t.takeDamage(aoeDmg);
          if (killed) {
            this.explosions.push(new Explosion(t.cx, t.cy, true));
            if (!t.isPlayer) {
              this.addKill(t.cx, t.cy);
            } else {
              this.gameOver = true;
            }
          }
        }
      }
    }
  }

  private applyRegen(): void {
    if (!this.player.skills) return;
    const regenLevel = this.player.skills.regen.level;
    if (regenLevel > 0) {
      const heal = getRegenHeal(regenLevel);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
    }
  }

  private checkUpgrade(): void {
    if (this.playerLevel > this.player.level) {
      this.player.level = this.playerLevel;
      if (this.reducedLevelUps > 0) this.reducedLevelUps--;
      this.upgrading = true;
      this.showFlipCards = true;
      this.paused = true;
      this.sound.playLevelUp();

      // 生成三个分类池的选项
      // 死神契约生效期间不出现在池中
      const specialPool = this.reducedLevelUps > 0
        ? SPECIAL_POOL.filter(s => s.key !== 'killReduce')
        : SPECIAL_POOL;

      this.flipData = {
        basic: pickWeightedOptions(BASIC_POOL, 2, this.selectedKeys.filter(k => ['hp','attack','speed'].includes(k)), this.weaponLevels),
        weapon: pickWeightedOptions(WEAPON_POOL, 2, this.selectedKeys, this.weaponLevels),
        special: pickWeightedOptions(specialPool, 2, this.selectedKeys, this.weaponLevels),
      };
      this.emitState();

      // 大型坦克追击
      if (this.largeTank && this.largeTank.alive && this.largeTank.pursuitTimer !== undefined) {
        this.largeTank.pursuitTimer = 300;
      }

      // 每 5 级标记大型坦克复活
      if (this.playerLevel > 0 && this.playerLevel % LARGE_TANK_RESPAWN_LEVEL_INTERVAL === 0) {
        if (this.playerLevel !== this.lastPlayerLevelForRespawn && this.playerHasAnySpecialSkill()) {
          this.lastPlayerLevelForRespawn = this.playerLevel;
          if ((!this.largeTank || !this.largeTank.alive) && !this.largeTankWarningVisible) {
            this.pendingLargeTankRespawn = true;
          }
        }
      }
    }
  }

  /** 应用翻转卡片选择 */
  applyFlipChoice(category: string, key: string): void {
    // 解析子选择复合 key（如 iceSlow:cooldown）
    const colonIdx = key.indexOf(':');
    const baseKey = colonIdx > 0 ? key.slice(0, colonIdx) : key;
    const subChoice = colonIdx > 0 ? key.slice(colonIdx + 1) : null;

    this.selectedKeys.push(baseKey);

    switch (category) {
      case 'basic':
        if (baseKey === 'hp') { this.hpChoiceCount++; const bonus = 2 + Math.floor(this.hpChoiceCount * 0.5); this.player.maxHp += bonus; this.player.hp = this.player.maxHp; }
        else if (baseKey === 'attack') { this.player.attack += 1; }
        else if (baseKey === 'speed') { if (this.player.skills) this.player.skills.speed.level++; }
        break;

      case 'weapon':
        this.weaponLevels[baseKey] = (this.weaponLevels[baseKey] || 0) + 1;
        if (baseKey === 'mine') this.skillManager.onSkillChosen('mine' as any);
        else if (baseKey === 'explosive') this.skillManager.onSkillChosen('explosive' as any);
        break;

      case 'special':
        this.specialPickCount++;
        if (this.player.skills) {
          const sk = this.player.skills.special[baseKey as keyof typeof this.player.skills.special];
          if (sk) sk.level++;
        }

        // 子选择：冰封 → cooldown/slow，分身 → cooldown/count
        if (subChoice) {
          if (baseKey === 'iceSlow') {
            if (subChoice === 'cooldown') this.skillManager.onIceSlowCooldownBoost();
            else this.skillManager.onIceSlowSlowBoost();
          } else if (baseKey === 'clone') {
            if (subChoice === 'cooldown') this.skillManager.onCloneCooldownBoost();
            else this.skillManager.onCloneCountBoost();
          }
        } else if (baseKey === 'regen') {
          if (this.player.skills) this.player.skills.regen.level++;
        } else if (baseKey === 'killReduce') {
          this.permanentKillReduction++;
          this.reducedLevelUps += 3;
        } else {
          this.skillManager.onSkillChosen(baseKey as any);
        }
        this.sound.playSpecialSkillActivate();
        if (this.specialPickCount % 2 === 0) this.boostAllEnemies();
        break;
    }

    this.upgrading = false;
    this.showFlipCards = false;
    this.flipData = null;
    this.paused = false;
    this.resolveDeferredRespawn();
    this.emitState();
  }

  /** 有效击杀数（含永久减免虚拟击杀） */
  private get effectiveKills(): number {
    return this.kills + this.permanentKillReduction * this.player.level;
  }

  /** 统一击杀计数 */
  private addKill(wx: number, wy: number): void {
    this.addWreckage(wx, wy);
    this.kills += 1 + (this.reducedLevelUps > 0 ? 1 : 0);
    this.score = this.kills;
    this.playerLevel = getLevelFromKills(this.effectiveKills, this.difficulty);
    this.applyRegen();
    this.checkUpgrade();
  }

  /** 生成敌人死亡残骸 */
  private addWreckage(x: number, y: number): void {
    this.wreckages.push({ x, y, timer: 300 });
  }

  /** 全场存活敌人各随机翻倍一项属性 + 变黑 */
  private boostAllEnemies(): void {
    const stats = ['hp', 'speed', 'damage'] as const;
    for (const t of this.tanks) {
      if (!t.alive || t.isPlayer || (t as any).isClone) continue;
      const pick = stats[Math.floor(Math.random() * stats.length)];
      if (pick === 'hp') { t.maxHp *= 2; t.hp = t.maxHp; }
      else if (pick === 'speed') { (t as any).speedMult = ((t as any).speedMult || 1) * 2; }
      else { t.attack *= 2; }
      (t as any).boosted = true;
    }
  }

  /** 升级结算后触发暂缓的大型坦克复活 */
  private resolveDeferredRespawn(): void {
    if (this.pendingLargeTankRespawn) {
      this.pendingLargeTankRespawn = false;
      if ((!this.largeTank || !this.largeTank.alive) && !this.largeTankWarningVisible) {
        this.startLargeTankWarning();
      }
    }
  }

  /** 切换音效 */
  toggleSound(): void {
    this.sound.toggleMute();
    this.emitState();
  }

  private spawnEnemy(): void {
    const hp = this.getScaledEnemyHp();
    const enemy = trySpawnEnemy(
      this.map, this.tanks, this.kills,
      () => hp,
      getEnemySpeedMultiplier,
      (_k: number) => 1,
    );

    if (enemy) {
      this.tanks.push(enemy);
      this.enemiesSpawned++;
    }
  }

  /** 在指定位置生成敌人 */
  private spawnEnemyAt(col: number, row: number): void {
    const sx = col * CELL + (CELL - TANK_SIZE) / 2;
    const sy = row * CELL + (CELL - TANK_SIZE) / 2;

    const blocked = this.tanks.some(
      t => t.alive && Math.abs(t.x - sx) < TANK_SIZE && Math.abs(t.y - sy) < TANK_SIZE
    );
    if (blocked) { this.spawnEnemy(); return; }

    const hp = this.getScaledEnemyHp();
    const enemy = new Tank(sx, sy, 3 /* DOWN */, false);
    enemy.flash = 30;
    enemy.maxHp = hp;
    enemy.hp = hp;
    this.tanks.push(enemy);
    this.enemiesSpawned++;
  }

  /** 每 2.5 分钟翻倍的敌人血量 */
  private getScaledEnemyHp(): number {
    const baseHp = getEnemyHp(this.kills, this.difficulty);
    const intervals = Math.floor(this.gameTime / 150); // 每 150 秒
    return baseHp * Math.pow(2, intervals);
  }

  private emitState(): void {
    if (!this.onStateChange) return;

    this.onStateChange({
      score: this.score,
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      attack: this.player.attack,
      level: this.player.level,
      expProgress: getKillExpProgress(this.effectiveKills, this.player.level, this.difficulty),
      expNeeded: getKillExpNeeded(this.player.level, this.difficulty),
      kills: this.kills,
      timeSurvived: Math.floor(this.gameTime),
      gameOver: this.gameOver,
      paused: this.paused,
      upgrading: this.upgrading,
      showFlipCards: this.showFlipCards,
      flipData: this.flipData,
      themeId: this.theme.id,
      difficulty: this.difficulty,
      skills: this.player.skills || createDefaultSkills(),
      specialSkills: this.player.skills?.special || createDefaultSkills().special,
      hasLargeTankWarning: this.largeTankWarningVisible,
      soundMuted: this.sound.isMuted,
      weaponLevels: { ...this.weaponLevels },
      specialPickCount: this.specialPickCount,
    });
  }

  // ====== 绘制 ======
  private draw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, GAME_W, GAME_H);

    this.drawMap(ctx);

    // 网格线
    ctx.strokeStyle = this.theme.gridColor;
    ctx.lineWidth = 0.5;
    for (let i = 0; i <= COLS; i++) {
      ctx.beginPath();
      ctx.moveTo(i * CELL, 0);
      ctx.lineTo(i * CELL, GAME_H);
      ctx.stroke();
    }
    for (let i = 0; i <= ROWS; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * CELL);
      ctx.lineTo(GAME_W, i * CELL);
      ctx.stroke();
    }

    // 大型坦克预警
    if (this.largeTankWarningVisible) {
      this.drawLargeTankWarning(ctx);
    }

    // 坦克
    for (const t of this.tanks) {
      t.draw(ctx, this.frameCount, this.theme);
    }

    // 大型坦克
    if (this.largeTank && this.largeTank.alive) {
      this.largeTank.draw(ctx, this.frameCount, this.theme);
    }

    // 子弹
    for (const b of this.bullets) {
      b.draw(ctx);
    }

    // 地雷
    for (const m of this.mines) {
      if (!m.alive) continue;
      const pulse = 1 + 0.3 * Math.sin(m.pulseTimer * 0.1);
      ctx.fillStyle = 'rgba(255,50,0,0.6)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.size * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 残骸
    for (const w of this.wreckages) {
      const alpha = w.timer / 300;
      ctx.fillStyle = `rgba(80,80,80,${alpha * 0.6})`;
      ctx.fillRect(w.x - 8, w.y - 8, 16, 16);
      ctx.strokeStyle = `rgba(150,150,150,${alpha * 0.4})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(w.x - 8, w.y - 8, 16, 16);
    }

    // 特效
    for (const e of this.explosions) e.draw(ctx);
    for (const e of this.meleeEffects) e.draw(ctx);
    for (const e of this.explosiveEffects) e.draw(ctx);

    // 暂停
    if (this.paused && !this.gameOver && !this.showFlipCards) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, GAME_W, GAME_H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 48px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⏸ 暂停中', GAME_W / 2, GAME_H / 2 - 20);
      ctx.font = '18px Arial';
      ctx.fillStyle = '#aaa';
      ctx.fillText('按 Enter 继续', GAME_W / 2, GAME_H / 2 + 40);
    }
  }

  private drawLargeTankWarning(ctx: CanvasRenderingContext2D): void {
    const progress = 1 - this.largeTankWarningTimer / LARGE_TANK_WARNING_DURATION;
    // 屏幕边缘红光闪烁，越接近生成越明显
    const alpha = (0.04 + 0.06 * Math.sin(progress * Math.PI * 8)) * (0.3 + progress * 0.7);
    ctx.fillStyle = `rgba(255,0,0,${alpha})`;
    ctx.fillRect(0, 0, GAME_W, GAME_H);
  }

  private drawMap(ctx: CanvasRenderingContext2D): void {
    const t = this.theme;
    ctx.fillStyle = t.groundColor;
    ctx.fillRect(0, 0, GAME_W, GAME_H);

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const x = col * CELL;
        const y = row * CELL;
        const cell = this.map[row][col];

        switch (cell) {
          case 1:
            ctx.fillStyle = t.brickColor;
            ctx.fillRect(x, y, CELL, CELL);
            ctx.strokeStyle = t.brickStroke;
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, CELL, CELL);
            ctx.beginPath();
            ctx.moveTo(x + CELL / 2, y);
            ctx.lineTo(x + CELL / 2, y + CELL);
            ctx.moveTo(x, y + CELL / 2);
            ctx.lineTo(x + CELL, y + CELL / 2);
            ctx.stroke();
            ctx.fillStyle = t.brickHighlight;
            ctx.fillRect(x + 2, y + 2, CELL / 2 - 3, CELL / 2 - 3);
            break;

          case 2:
            const grad = ctx.createLinearGradient(x, y, x + CELL, y + CELL);
            grad.addColorStop(0, t.steelGradient[0]);
            grad.addColorStop(0.5, t.steelGradient[1]);
            grad.addColorStop(1, t.steelGradient[2]);
            ctx.fillStyle = grad;
            ctx.fillRect(x, y, CELL, CELL);
            ctx.strokeStyle = t.steelRivet;
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);
            ctx.fillStyle = t.steelRivet;
            ctx.beginPath();
            ctx.arc(x + 4, y + 4, 2, 0, Math.PI * 2);
            ctx.arc(x + CELL - 4, y + 4, 2, 0, Math.PI * 2);
            ctx.arc(x + 4, y + CELL - 4, 2, 0, Math.PI * 2);
            ctx.arc(x + CELL - 4, y + CELL - 4, 2, 0, Math.PI * 2);
            ctx.fill();
            break;
        }
      }
    }
  }

  // ====== 外部控制 ======
  togglePause(): void {
    if (this.gameOver || this.showFlipCards) return;
    this.paused = !this.paused;
    this.emitState();
  }

  restart(): void {
    this.init();
    this.emitState();
  }

  handleKeyDown(key: string): void {
    if (key in this.keys) {
      (this.keys as unknown as Record<string, boolean>)[key] = true;
    }
    if (key === 'Enter') this.togglePause();
    if ((key === 'r' || key === 'R') && this.gameOver) this.restart();
  }

  handleKeyUp(key: string): void {
    if (key in this.keys) {
      (this.keys as unknown as Record<string, boolean>)[key] = false;
    }
  }
}
