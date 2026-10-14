/**
 * 武器数据配置表
 */
export interface WeaponConfig {
  id: string;
  name: string;
  description: string;
  damage: number;          // 单发伤害
  cooldown: number;        // 攻击间隔（秒）
  projectileSpeed: number; // 弹道速度
  projectileCount: number; // 初始投射物数量
  range: number;           // 索敌/攻击范围
  color: string;
}

export const WEAPON_TYPES: Record<string, WeaponConfig> = {
  magicMissile: {
    id: 'magicMissile',
    name: '魔法飞弹',
    description: '自动追踪最近敌人，高频单体击杀',
    damage: 3,
    cooldown: 0.75,
    projectileSpeed: 520,
    projectileCount: 1,
    range: 650,
    color: '#ff79c6',
  },
  orbitalSpheres: {
    id: 'orbitalSpheres',
    name: '星辰法球',
    description: '环绕自身旋转的护体星球，击退贴脸怪潮',
    damage: 2,
    cooldown: 0.1, // 持续存在
    projectileSpeed: 3.5, // 旋转角速度 (rad/s)
    projectileCount: 2, // 初始 2 颗法球
    range: 75, // 旋转半径
    color: '#8be9fd',
  },
  thunderStrike: {
    id: 'thunderStrike',
    name: '天罚神雷',
    description: '引动九天雷霆随机轰击大范围内密集怪群',
    damage: 8,
    cooldown: 2.2,
    projectileSpeed: 0,
    projectileCount: 1,
    range: 500,
    color: '#f1fa8c',
  },
};
