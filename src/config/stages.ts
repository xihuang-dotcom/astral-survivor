export interface StageConfig {
  id: number;
  name: string;
  themeColor: string;
  gridColor: string;
  targetTime: number; // 几秒召唤 Boss 判定通关
  bossName: string;
  /** 对应 enemies.ts BOSSES 表中的 key（Boss 按关查表，不再写死 BOSS_CONFIG） */
  bossId: string;
  /** Boss 登场秒数（= targetTime；独立字段方便以后做"提前预警/延后狂暴"变体） */
  spawnAfter: number;
  /** 刷怪基础间隔（秒）——分关配置；体验快改：6s 起步逐关递减（用户拍板）。Spawner 按关内进度收至 ×0.58 */
  spawnInterval: number;
  /** 局内间隔下限（秒）——进度归一加速的地板（替换旧全局 0.18，防失控怪潮） */
  intervalFloor: number;
  /** 本关同屏存活上限（读屏可读性红线；Boss 登场不受此限） */
  maxAlive: number;
}

export const STAGES: StageConfig[] = [
  {
    id: 1,
    name: '第 1 关: 静谧古迹',
    themeColor: '#181920',
    gridColor: '#232431',
    targetTime: 75, // D方案：90 → 75（与 spawnAfter 同步；前批遗漏，设计定稿 75s 出 Boss）
    bossName: '虚空魔女·艾莉丝',
    bossId: 'boss_witch',
    spawnAfter: 75, // D方案：90 → 75（Boss 75s 出，新手全程≤3:00）
    spawnInterval: 5.5, // D方案：8.0 → 5.5（秒杀感需要密度支撑）
    intervalFloor: 2.2, // D方案：3.0 → 2.2
    maxAlive: 28, // D方案：24 → 28
  },
  {
    id: 2,
    name: '第 2 关: 熔岩焦土',
    themeColor: '#281414',
    gridColor: '#451c1c',
    targetTime: 120,
    bossName: '炽炎狂暴领主',
    bossId: 'boss_inferno',
    spawnAfter: 120,
    spawnInterval: 5.0, // 体验快改：1.8 → 5.0（时间递减=速度递增由 Spawner 局内处理）
    intervalFloor: 2.0,
    maxAlive: 40,
  },
  {
    id: 3,
    name: '第 3 关: 幽暗森林',
    themeColor: '#14201a',
    gridColor: '#1f3328',
    targetTime: 150,
    bossName: '荆棘之王·蔓森',
    bossId: 'boss_thorn',
    spawnAfter: 150,
    spawnInterval: 4.2, // 体验快改：1.7 → 4.2
    intervalFloor: 1.7,
    maxAlive: 48,
  },
  {
    id: 4,
    name: '第 4 关: 冰封雪原',
    themeColor: '#15202b',
    gridColor: '#22384c',
    targetTime: 180,
    bossName: '极寒霜龙',
    bossId: 'boss_frost',
    spawnAfter: 180,
    spawnInterval: 3.6, // 体验快改：1.6 → 3.6
    intervalFloor: 1.5,
    maxAlive: 54,
  },
  {
    id: 5,
    name: '第 5 关: 雷暴天穹',
    themeColor: '#22201a',
    gridColor: '#3a3524',
    targetTime: 210,
    bossName: '雷霆泰坦',
    bossId: 'boss_titan',
    spawnAfter: 210,
    spawnInterval: 3.0, // 体验快改：1.5 → 3.0
    intervalFloor: 1.3,
    maxAlive: 60,
  },
  {
    id: 6,
    name: '第 6 关: 虚空深渊',
    themeColor: '#1a1424',
    gridColor: '#2c2140',
    targetTime: 240,
    bossName: '虚空领主·终焉',
    bossId: 'boss_void',
    spawnAfter: 240,
    spawnInterval: 2.5, // 体验快改：1.4 → 2.5
    intervalFloor: 1.2,
    maxAlive: 64,
  },
];
