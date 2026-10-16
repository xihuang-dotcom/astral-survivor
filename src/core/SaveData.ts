import { platform } from '../platform/Platform.js';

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

  public load(): PlayerSaveData {
    try {
      const raw = platform.storage.getItem(SAVE_KEY);
      if (raw) {
        return { ...this.getDefaultData(), ...JSON.parse(raw) };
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
