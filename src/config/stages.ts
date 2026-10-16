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
  },
];
