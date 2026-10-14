/**
 * 怪物数据配置表
 */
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
};
