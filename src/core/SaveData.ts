import { platform } from '../platform/Platform.js';
import { STAGES } from '../config/stages.js';
import { SKINS } from '../config/skins.js';

export interface PlayerSaveData {
  gold: number;
  unlockedStages: number; // 当前解锁的最大关卡 (1, 2)
  currentSkin: string;    // 当前佩戴皮肤 ID
  unlockedSkins: string[]; // 已解锁皮肤列表
  // 局外天赋等级
  talents: {
    strength: number; // 永久攻击力提升
    vitality: number; // 永久最大生命提升
    agility: number;  // 永久移动速度提升
  };
}

const SAVE_KEY = 'glm_game_save_v1';

export class SaveManager {
  private static instance: SaveManager;
  public data: PlayerSaveData;

  private constructor() {
    this.data = this.load();
  }

  public static getInstance(): SaveManager {
    if (!SaveManager.instance) {
      SaveManager.instance = new SaveManager();
    }
    return SaveManager.instance;
  }

  private getDefaultData(): PlayerSaveData {
    return {
      gold: 50, // 初始赠送 50 启动金币
      unlockedStages: 1,
      currentSkin: 'default_pink',
      unlockedSkins: ['default_pink'],
      talents: {
        strength: 0,
        vitality: 0,
        agility: 0,
      },
    };
  }

  /**
   * 存档清洗（P1-3 / 审查项 M4）
   * localStorage 里的存档可被 F12 / 改机工具直接改写（如 gold: 999999999、
   * unlockedStages: 999、talents.strength: 1e9），原版 `{...default, ...parsed}`
   * 原样收下 → 改档即刷钱/越权解锁。这里对每个字段做类型+范围钳制：
   * 非法值不抛错、静默回退到该项默认值，只丢弃坏字段而不毁掉整档。
   */
  private sanitize(raw: unknown): PlayerSaveData {
    const out = this.getDefaultData();
    if (!raw || typeof raw !== 'object') return out;
    const r = raw as Record<string, unknown>;

    // 金币：有限数、非负、整数、封顶（正常玩法几局到几千，1000 万足够宽）
    if (typeof r.gold === 'number' && Number.isFinite(r.gold)) {
      out.gold = Math.min(10_000_000, Math.max(0, Math.floor(r.gold)));
    }
    // 解锁关卡：钳在 [1, 实际关卡数]，改 999 也只到最后一关
    if (typeof r.unlockedStages === 'number' && Number.isFinite(r.unlockedStages)) {
      out.unlockedStages = Math.min(STAGES.length, Math.max(1, Math.floor(r.unlockedStages)));
    }
    // 当前皮肤：必须是皮肤表里真实存在的 id
    if (typeof r.currentSkin === 'string' && r.currentSkin in SKINS) {
      out.currentSkin = r.currentSkin;
    }
    // 已解锁皮肤列表：过滤掉不存在的 id、去重、保证默认皮在列
    if (Array.isArray(r.unlockedSkins)) {
      const valid = [
        ...new Set(
          r.unlockedSkins.filter((s): s is string => typeof s === 'string' && s in SKINS)
        ),
      ];
      if (!valid.includes('default_pink')) valid.unshift('default_pink');
      out.unlockedSkins = valid;
      // 佩戴中的皮肤若不在解锁列表，强制收回默认（防「白嫖佩戴」）
      if (!valid.includes(out.currentSkin)) out.currentSkin = 'default_pink';
    }
    // 天赋：逐项钳 [0, 50] 整数（满级远低于 50，改 1e9 无效）
    const t = r.talents;
    if (t && typeof t === 'object') {
      const src = t as Record<string, unknown>;
      (['strength', 'vitality', 'agility'] as const).forEach((k) => {
        const v = src[k];
        if (typeof v === 'number' && Number.isFinite(v)) {
          out.talents[k] = Math.min(50, Math.max(0, Math.floor(v)));
        }
      });
    }
    return out;
  }

  public load(): PlayerSaveData {
    try {
      const raw = platform.storage.getItem(SAVE_KEY);
      if (raw) {
        // P1-3：过清洗而不是 {...default, ...parsed} 原样展开
        return this.sanitize(JSON.parse(raw));
      }
    } catch (e) {
      console.warn('读取本地存档失败，使用默认存档', e);
    }
    return this.getDefaultData();
  }

  public save(): void {
    try {
      platform.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.error('保存本地存档失败', e);
    }
  }

  public addGold(amount: number): void {
    this.data.gold += amount;
    this.save();
  }
}
