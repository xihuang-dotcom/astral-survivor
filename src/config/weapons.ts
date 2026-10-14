/**
 * 武器数据配置表
 * 新增武器 = 加条目 + （如有新弹道行为）写一个 Weapon 子类
 */
export interface WeaponConfig {
  id: string;
  name: string;
  description: string;
  damage: number;          // 单发伤害
  cooldown: number;        // 攻击间隔（秒）
  projectileSpeed: number; // 弹道速度
  projectileCount: number; // 每轮发射数量
  range: number;           // 索敌范围
  color: string;
}

/** 所有武器配置（键名便于按 id 查） */
export const WEAPON_TYPES: Record<string, WeaponConfig> = {
  magicMissile: {
    id: 'magicMissile',
    name: '魔法飞弹',
    description: '自动追踪最近的敌人，发射闪烁的魔力光弹',
    damage: 2,
    cooldown: 0.8,
    projectileSpeed: 500,
    projectileCount: 1,
    range: 600,
    color: '#f472b6',
  },
};
