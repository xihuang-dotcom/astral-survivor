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
  /** 同一目标的受击节拍（秒）——持续接触型武器（法球）用，
   * 与 cooldown 一起走 dt 冷却体系（P1-4/M7 统一，不再硬编码墙钟） */
  hitCooldown?: number;
}

export const WEAPON_TYPES: Record<string, WeaponConfig> = {
  magicMissile: {
    id: 'magicMissile',
    name: '魔法飞弹',
    description: '自动追踪最近敌人，高频单体击杀',
    damage: 3,
    cooldown: 0.6, // 初档攻速 0.6s（枫岚二轮实测 0.66s 仍不够爽，拍板 0.6）；长按=冷却节拍连射，升级成长见 Weapon.cooldownScale
    projectileSpeed: 520,
    projectileCount: 1,
    range: 650,
    color: '#ff79c6',
  },
  orbitalSpheres: {
    id: 'orbitalSpheres',
    name: '星辰法球',
    description: '环绕自身旋转的护体星球，击退贴脸怪潮',
    damage: 2.5, // 2→2.5（枫岚批 B 方案：自动火力补割草面）
    cooldown: 0.1, // 持续存在（法球常驻，开火节拍无意义）
    projectileSpeed: 3.5, // 旋转角速度 (rad/s)
    projectileCount: 3, // 初始 3 颗法球（原 2 颗，B 方案增强常驻输出）
    range: 62, // 旋转半径（75→62，枫岚：法球整体调小）
    color: '#8be9fd',
    hitCooldown: 0.35, // 同一怪受击节拍 350ms（原硬编码值，提到配置表统一管理）
  },
  thunderStrike: {
    id: 'thunderStrike',
    name: '天罚神雷',
    description: '引动九天雷霆随机轰击大范围内密集怪群',
    damage: 8,
    cooldown: 1.8, // 2.2→1.8（枫岚批 B 方案：清场爽感更密）
    projectileSpeed: 0,
    projectileCount: 1,
    range: 500,
    color: '#f1fa8c',
  },
};
