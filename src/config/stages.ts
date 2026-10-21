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
  /** 刷怪基础间隔（秒）——分关配置（枫岚：第一关3s，别一上来就难；整体放缓，怪少而耐打） */
  spawnInterval: number;
}

export const STAGES: StageConfig[] = [
  {
    id: 1,
    name: '第 1 关: 静谧古迹',
    themeColor: '#181920',
    gridColor: '#232431',
    targetTime: 90,
    bossName: '虚空魔女·艾莉丝',
    bossId: 'boss_witch',
    spawnAfter: 90,
    spawnInterval: 3.0, // 枫岚：第一关怪密度 3s，新手友好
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
    spawnInterval: 1.8, // 枫岚三轮实测"怪物太多"：1.1 → 1.8（配合血量分档 T1/T2 提升单怪质量）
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
    spawnInterval: 1.7,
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
    spawnInterval: 1.6,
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
    spawnInterval: 1.5,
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
    spawnInterval: 1.4,
  },
];
