/**
 * 怪物数据配置表
 * 以后新增怪物 = 在这里加一个条目，引擎自动生效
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
  // 出现时间段（秒），用于难度曲线
  spawnAfter: number;   // 游戏开始后多少秒开始出现
  weight: number;       // 生成权重（越大越常见）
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
    damage: 8,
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
    speed: 130,
    damage: 5,
    expDrop: 1,
    spawnAfter: 25,
    weight: 60,
  },
  {
    id: 'golem',
    name: '岩石魔像',
    color: '#fca5a5',
    eyeColor: '#991b1b',
    radius: 24,
    hp: 15,
    speed: 40,
    damage: 20,
    expDrop: 5,
    spawnAfter: 60,
    weight: 20,
  },
];
