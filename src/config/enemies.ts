/**
 * 怪物数据配置表
 */
export type EnemyBehavior = 'chase' | 'dasher' | 'archer' | 'orbiter';

export interface EnemyConfig {
  id: string;
  name: string;
  color: string;        // 身体主色
  eyeColor: string;     // 眼睛颜色
  radius: number;       // 碰撞与绘制半径
  hp: number;           // 基础血量
  speed: number;        // 移动速度 像素/秒
  damage: number;       // 触碰玩家伤害
  expDrop: number;      // 击杀掉落经验值
  spawnAfter: number;   // 游戏开始后多少秒开始出现
  weight: number;       // 生成权重
  isBoss?: boolean;     // 是否为首领 Boss
  behavior: EnemyBehavior; // AI 行为类型
}

export const ENEMY_TYPES: EnemyConfig[] = [
  {
    id: 'slime',
    name: '粘液史莱姆',
    color: '#6ee7b7',
    eyeColor: '#065f46',
    radius: 13,
    hp: 3,
    speed: 70,
    damage: 6,
    expDrop: 1,
    spawnAfter: 0,
    weight: 100,
    behavior: 'chase',
  },
  {
    id: 'bat',
    name: '暗夜蝙蝠',
    color: '#c4b5fd',
    eyeColor: '#7c3aed',
    radius: 10,
    hp: 2,
    speed: 135,
    damage: 4,
    expDrop: 1,
    spawnAfter: 20,
    weight: 60,
    behavior: 'orbiter',
  },
  {
    id: 'golem',
    name: '岩石魔像',
    color: '#fca5a5',
    eyeColor: '#991b1b',
    radius: 24,
    hp: 18,
    speed: 42,
    damage: 16,
    expDrop: 6,
    spawnAfter: 50,
    weight: 25,
    behavior: 'chase',
  },
  {
    id: 'dasher',
    name: '疾影刺客',
    color: '#f472b6',
    eyeColor: '#831843',
    radius: 11,
    hp: 4,
    speed: 95,
    damage: 10,
    expDrop: 2,
    spawnAfter: 35,
    weight: 40,
    behavior: 'dasher',
  },
  {
    id: 'spitter',
    name: '毒液射手',
    color: '#a3e635',
    eyeColor: '#365314',
    radius: 12,
    hp: 5,
    speed: 60,
    damage: 6,
    expDrop: 3,
    // E-1：35s → 15s 提前登场——弹幕是擦弹教材，前 20 秒就要让玩家见到第一条弹幕
    spawnAfter: 15,
    weight: 30,
    behavior: 'archer',
  },
];

export const BOSS_CONFIG: EnemyConfig = {
  id: 'boss_witch',
  name: '虚空魔女·艾莉丝',
  color: '#bd93f9',
  eyeColor: '#ff5555',
  radius: 38,
  hp: 240,
  speed: 55,
  damage: 28,
  expDrop: 40,
  spawnAfter: 90, // 90 秒登场
  weight: 0,
  isBoss: true,
  behavior: 'chase',
};

/** 第 2 关 Boss：炽炎狂暴领主（与 stages.ts 中 stage 2 的 bossId 对应） */
export const BOSS_STAGE2_CONFIG: EnemyConfig = {
  id: 'boss_inferno',
  name: '炽炎狂暴领主',
  color: '#f97362',
  eyeColor: '#fef08a',
  radius: 44,
  hp: 420,
  speed: 50,
  damage: 34,
  expDrop: 80,
  spawnAfter: 120, // 120 秒登场
  weight: 0,
  isBoss: true,
  behavior: 'chase',
};

/** Boss 查表：key 为 stages.ts 中 StageConfig.bossId */
export const BOSSES: Record<string, EnemyConfig> = {
  [BOSS_CONFIG.id]: BOSS_CONFIG,
  [BOSS_STAGE2_CONFIG.id]: BOSS_STAGE2_CONFIG,
};

/** 按 bossId 取 Boss 配置，找不到时回退到一关 Boss（防配表手误导致无 Boss） */
export function getBossConfig(bossId: string): EnemyConfig {
  return BOSSES[bossId] ?? BOSS_CONFIG;
}
