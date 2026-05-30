// ============================================================
//  坦克大战 — 钢墙字母 + 30% 砖箱三地图
// ============================================================

import type { GameMap, ThemeId } from './types';
import { CellType } from './types';
import { COLS, ROWS } from './constants';

const STEEL = CellType.STEEL;
const BRICK = CellType.BRICK;

/** 钢墙字母（5×5） */
const LETTERS: Record<string, string[]> = {
  X: ['#...#','.#.#.','..#..','.#.#.','#...#'],
  H: ['#...#','#...#','#####','#...#','#...#'],
  Y: ['#...#','.#.#.','..#..','..#..','..#..'],
  W: ['#...#','#...#','#.#.#','#.#.#','.#.#.'],
  G: ['.###.','#....','#.##.','#...#','.###.'],
};

function drawLetter(m: GameMap, col: number, row: number, letter: string): void {
  const p = LETTERS[letter]; if (!p) return;
  for (let r = 0; r < p.length; r++)
    for (let c = 0; c < p[r].length; c++)
      if (p[r][c] === '#' && row+r >= 2 && row+r < ROWS-2 && col+c >= 2 && col+c < COLS-2)
        m[row+r][col+c] = STEEL;
}

function clearPlayerSpawn(m: GameMap): void {
  const cx = Math.floor(COLS/2), cy = Math.floor(ROWS/2);
  for (let r = cy-2; r <= cy+2; r++)
    for (let c = cx-3; c <= cx+3; c++)
      if (r>=0 && r<ROWS && c>=0 && c<COLS) m[r][c] = CellType.EMPTY;
}

function clearEdges(m: GameMap): void {
  for (let c=0; c<COLS; c++) { m[0][c]=0; m[1][c]=0; m[ROWS-2][c]=0; m[ROWS-1][c]=0; }
  for (let r=0; r<ROWS; r++) { m[r][0]=0; m[r][1]=0; m[r][COLS-2]=0; m[r][COLS-1]=0; }
}

/** 填充砖箱到指定数量（~30% ≈ 230 格） */
function fillBricks(m: GameMap, positions: [number,number][]): void {
  for (const [r, c] of positions)
    if (r>=2 && r<ROWS-2 && c>=2 && c<COLS-2 && m[r][c]===0) m[r][c] = BRICK;
}

// ====== 地图 1 — X H Y ======
function createHellMap(): GameMap {
  const m: GameMap = Array.from({length: ROWS}, () => Array(COLS).fill(0));
  drawLetter(m, 3, 3, 'X');    // 左上 X
  drawLetter(m, 12, 10, 'H');  // 中左 H
  drawLetter(m, 24, 3, 'Y');   // 右上 Y

  // 砖箱 ~30%：散落掩体群
  const bricks: [number,number][] = [];
  for (let r = 3; r < 21; r += 2) for (let c = 4; c < 28; c += 3) {
    if (r % 4 === 0) bricks.push([r,c], [r,c+1]);
    else bricks.push([r,c]);
  }
  fillBricks(m, bricks);
  clearPlayerSpawn(m); clearEdges(m);
  return m;
}

// ====== 地图 2 — W X W ======
function createForestMap(): GameMap {
  const m: GameMap = Array.from({length: ROWS}, () => Array(COLS).fill(0));
  drawLetter(m, 3, 4, 'W');    // 左 W
  drawLetter(m, 14, 15, 'X');  // 中下 X
  drawLetter(m, 24, 4, 'W');   // 右 W

  // 砖箱 ~30%：水平走廊
  const bricks: [number,number][] = [];
  for (let r = 3; r < 22; r++) for (let c = 3; c < 29; c += 4) {
    if (c % 8 === 3) bricks.push([r,c], [r,c+1]);
    else bricks.push([r,c]);
  }
  fillBricks(m, bricks);
  clearPlayerSpawn(m); clearEdges(m);
  return m;
}

// ====== 地图 3 — G G ======
function createWW2Map(): GameMap {
  const m: GameMap = Array.from({length: ROWS}, () => Array(COLS).fill(0));
  drawLetter(m, 4, 4, 'G');    // 左上 G
  drawLetter(m, 22, 4, 'G');   // 右上 G
  drawLetter(m, 4, 17, 'G');   // 左下 G
  drawLetter(m, 22, 17, 'G');  // 右下 G

  // 砖箱 ~30%：散点矩阵
  const bricks: [number,number][] = [];
  for (let r = 3; r < 21; r += 3) for (let c = 3; c < 29; c += 3) {
    bricks.push([r,c]);
    if ((r+c) % 5 === 0) bricks.push([r+1,c], [r,c+1]);
  }
  fillBricks(m, bricks);
  clearPlayerSpawn(m); clearEdges(m);
  return m;
}

export function createMap(themeId?: ThemeId): GameMap {
  switch (themeId) {
    case 'hell':  return createHellMap();
    case 'forest': return createForestMap();
    case 'ww2':   return createWW2Map();
    default:      return createForestMap();
  }
}
