/**
 * 怪物数据配置表
 *
 * 血量分档（枫岚需求：生命档次变多，武器伤害成长更有意义）：
 * 同一基础怪按 tier 分三档，靠装饰特征区分（非仅大小、不加深体色）——
 *   T0 普通 ：素体
 *   T1 精英 ：头顶小光环 + 身侧光点，HP ×2.5，经验 ×1.5
 *   T2 精锐 ：小皇冠 + 环绕星星 + 金色光晕，HP ×5.5，伤害 ×1.3，经验 ×3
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
    name: '果冻史莱姆',
    color: '#7DF1C0',
    eyeColor: '#2E7D5F',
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
    name: '小飞菌',
    color: '#C9B6FF',
    eyeColor: '#5B3FBF',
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
    color: '#FFC9B0',
    eyeColor: '#A65B4B',
    radius: 24,
    hp: 10, // D方案：18 → 10（肉盾定位，2~4发）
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
    color: '#FF9EC7',
    eyeColor: '#C2457A',
    radius: 11,
    hp: 3, // D方案：4 → 3（刺客类标准怪）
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
    color: '#B8F26B',
    eyeColor: '#557A1F',
    radius: 12,
    hp: 3, // D方案：5 → 3（射手类）
    speed: 60,
    damage: 6,
    expDrop: 3,
    // E-1：35s → 15s 提前登场——弹幕是擦弹教材，前 20 秒就要让玩家见到第一条弹幕
    spawnAfter: 15,
    weight: 30,
    behavior: 'archer',
  },
];

/** tier 数值倍率表（Spawner / Enemy.reset 共用） */
export const TIER_MULT = [
  { hp: 1, damage: 1, exp: 1 },        // T0 普通
  { hp: 2.5, damage: 1.15, exp: 1.5 }, // T1 精英
  { hp: 5.5, damage: 1.3, exp: 3 },    // T2 精锐（关2~6补偿定稿：hp 5 → 5.5）
] as const;

export const BOSS_CONFIG: EnemyConfig = {
  id: 'boss_witch',
  name: '虚空魔女·艾莉丝',
  color: '#C9A6FF',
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
  color: '#FF9B7B',
  eyeColor: '#fef08a',
  radius: 44,
  hp: 420,
  speed: 50,
  damage: 34,
  expDrop: 80,
  spawnAfter: 120,
  weight: 0,
  isBoss: true,
  behavior: 'chase',
};

/** 第 3 关 Boss：荆棘之王·蔓森 */
export const BOSS_STAGE3_CONFIG: EnemyConfig = {
  id: 'boss_thorn',
  name: '荆棘之王·蔓森',
  color: '#7FE39A',
  eyeColor: '#14532d',
  radius: 42,
  hp: 620,
  speed: 52,
  damage: 36,
  expDrop: 100,
  spawnAfter: 150,
  weight: 0,
  isBoss: true,
  behavior: 'dasher',
};

/** 第 4 关 Boss：极寒霜龙 */
export const BOSS_STAGE4_CONFIG: EnemyConfig = {
  id: 'boss_frost',
  name: '极寒霜龙',
  color: '#9BDCFD',
  eyeColor: '#0c4a6e',
  radius: 46,
  hp: 850,
  speed: 56,
  damage: 40,
  expDrop: 130,
  spawnAfter: 180,
  weight: 0,
  isBoss: true,
  behavior: 'archer',
};

/** 第 5 关 Boss：雷霆泰坦 */
export const BOSS_STAGE5_CONFIG: EnemyConfig = {
  id: 'boss_titan',
  name: '雷霆泰坦',
  color: '#FFE066',
  eyeColor: '#713f12',
  radius: 48,
  hp: 1100,
  speed: 48,
  damage: 46,
  expDrop: 160,
  spawnAfter: 210,
  weight: 0,
  isBoss: true,
  behavior: 'chase',
};

/** 第 6 关 Boss：虚空领主·终焉 */
export const BOSS_STAGE6_CONFIG: EnemyConfig = {
  id: 'boss_void',
  name: '虚空领主·终焉',
  color: '#D0AAFB',
  eyeColor: '#4c1d95',
  radius: 52,
  hp: 1500,
  speed: 54,
  damage: 52,
  expDrop: 200,
  spawnAfter: 240,
  weight: 0,
  isBoss: true,
  behavior: 'orbiter',
};

/** Boss 查表：key 为 stages.ts 中 StageConfig.bossId */
export const BOSSES: Record<string, EnemyConfig> = {
  [BOSS_CONFIG.id]: BOSS_CONFIG,
  [BOSS_STAGE2_CONFIG.id]: BOSS_STAGE2_CONFIG,
  [BOSS_STAGE3_CONFIG.id]: BOSS_STAGE3_CONFIG,
  [BOSS_STAGE4_CONFIG.id]: BOSS_STAGE4_CONFIG,
  [BOSS_STAGE5_CONFIG.id]: BOSS_STAGE5_CONFIG,
  [BOSS_STAGE6_CONFIG.id]: BOSS_STAGE6_CONFIG,
};

/** 按 bossId 取 Boss 配置，找不到时回退到一关 Boss（防配表手误导致无 Boss） */
export function getBossConfig(bossId: string): EnemyConfig {
  return BOSSES[bossId] ?? BOSS_CONFIG;
}
