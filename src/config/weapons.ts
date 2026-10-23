/**
 * 武器数据配置表
 * 数值定稿：星界幸存者-武器被动卡数值定稿-2026-10-24（design-strategist）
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
  /** 同一目标的受击节拍（秒）——持续接触型武器（法球/飞刃）用，
   * 与 cooldown 一起走 dt 冷却体系（P1-4/M7 统一，不再硬编码墙钟） */
  hitCooldown?: number;

  // —— 冰霜锁链机制扩展字段（定稿 §3.1，改一行数字即可调）——
  /** 弹跳目标数（含首目标；countBonus 逐级 +1） */
  chainTargets?: number;
  /** 每跳搜敌半径 px */
  chainRange?: number;
  /** 减速幅度 0~1：0.25 = 减速 25%（敌速 ×0.75） */
  slowMul?: number;
  /** 减速时长 s */
  slowDuration?: number;
  /** 弹跳伤害衰减率/跳（0.80 = 每跳 ×0.8） */
  chainDecay?: number;

  // —— 旋转飞刃机制扩展字段（定稿 §4.1）——
  /** 显式角速度 rad/s（推荐字段，不复用 projectileSpeed） */
  angularSpeed?: number;
  /** 刃长 px（线段判定） */
  bladeLength?: number;
  /** 刃宽 px */
  bladeWidth?: number;
  /** 击退力度（0 = 无击退，飞刃与法球的核心差异） */
  knockback?: number;
}

export const WEAPON_TYPES: Record<string, WeaponConfig> = {
  magicMissile: {
    id: 'magicMissile',
    name: '魔法飞弹',
    description: '自动追踪最近敌人，高频单体击杀',
    damage: 3,
    cooldown: 0.5, // D方案：0.6 → 0.5（飞弹攻速全局参数）；长按=冷却节拍连射，升级成长见 Weapon.cooldownScale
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
  // —— 首批扩展武器（数值定稿 2026-10-24，上游锁调研 2026-10-23 §3.2）——
  iceChain: {
    id: 'iceChain',
    name: '冰霜锁链',
    description: '命中弹跳并减速，锁住一片怪群',
    damage: 3,             // 单跳基础伤害（第1跳全额）；3跳衰减 3→2.4→1.92
    cooldown: 1.4,         // 发射节拍（秒）—— MIN_COOLDOWN=0.2 地板兜底
    projectileSpeed: 480,  // 链弹飞行速度 px/s（低于飞弹 520，不抢戏）
    projectileCount: 1,    // 每次发射链弹数（连发强化 → 走弹跳，不加平行弹）
    range: 550,            // 索敌/射程 px（低于飞弹 650）
    color: '#74d4ff',      // 冰蓝（链条/粒子签名色）
    // —— 机制扩展（锁定项：chainTargets=3 / slowMul=0.25 / slowDuration=1.2）——
    chainTargets: 3,       // 弹跳目标数（已锁；countBonus 逐级 +1）
    chainRange: 220,       // 每跳搜敌半径 px
    slowMul: 0.25,         // 减速幅度 25%（已锁）→ 敌速 ×(1-0.25)=0.75
    slowDuration: 1.2,     // 减速时长 s（已锁；重复命中只刷新不叠）
    chainDecay: 0.8,       // 弹跳伤害衰减率/跳
  },
  spinningBlade: {
    id: 'spinningBlade',
    name: '旋转飞刃',
    description: '环绕自身的切割飞刃，穿透怪堆持续绞肉',
    damage: 2.2,           // 单跳伤害（受击节拍内每目标）
    cooldown: 0.1,         // 常驻（与法球同口径，开火节拍无意义）
    projectileSpeed: 4.0,  // （兼容字段位；角速度走 angularSpeed）
    projectileCount: 2,    // 初始刃数（已锁 2；countBonus 逐级 +1）
    range: 78,             // 环绕半径 px（比法球 62 宽 26%）
    color: '#ffb86c',      // 暖橙（与法球冷青一眼区分）
    hitCooldown: 0.35,     // 同一目标受击节拍（与法球对齐）
    // —— 机制扩展 ——
    angularSpeed: 4.0,     // 角速度 rad/s（cap 7.0；speedBonus 映射 +0.3/级）
    bladeLength: 30,       // 刃长 px（线段判定）
    bladeWidth: 5,         // 刃宽 px
    knockback: 0,          // 无击退（与法球的核心差异：怪留环内反复切割）
  },
};
