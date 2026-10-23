/**
 * 资产清单（美术资产接入 P0）
 *
 * key → Vite import URL → 加载分组。
 * 产物由 tools/prepare_assets.py 从 generated-images/*_clean.png 转码生成，
 * 原始 PNG 永不进包（规格 §3.6）。短英文名入库，禁中文/空格。
 */
import bgStarUrl from '../assets/img/bg_star.jpg';
import portraitHeroUrl from '../assets/img/portrait_hero.jpg';
import portraitBattleUrl from '../assets/img/portrait_battle.jpg';
import playerStandUrl from '../assets/img/player_stand.png';
import playerWalkUrl from '../assets/img/player_walk.png';
import playerStandDarkUrl from '../assets/img/player_stand_dark.png';
import playerWalkDarkUrl from '../assets/img/player_walk_dark.png';
import playerStandAzureUrl from '../assets/img/player_stand_azure.png';
import playerWalkAzureUrl from '../assets/img/player_walk_azure.png';
import playerVioletStandUrl from '../assets/img/player_violet_stand.png';
import playerVioletWalkUrl from '../assets/img/player_violet_walk.png';
import playerFrostStandUrl from '../assets/img/player_frost_stand.png';
import playerFrostWalkUrl from '../assets/img/player_frost_walk.png';
import portraitFrostUrl from '../assets/img/portrait_frost.jpg';
import type { AssetSpec } from '../core/AssetManager.js';

export const ASSET_MANIFEST: AssetSpec[] = [
  // P0 三张锁定位图：关1背景 + 菜单主立绘 + 战斗姿态副视觉
  { key: 'bg_star', url: bgStarUrl, group: 'boot' },
  { key: 'portrait_hero', url: portraitHeroUrl, group: 'boot' },
  { key: 'portrait_battle', url: portraitBattleUrl, group: 'boot', optional: true },
  // 主角形象 A：Q版战斗小人（色键抠图 PNG，player_stand 默认/ player_walk 移动）
  { key: 'player_stand', url: playerStandUrl, group: 'boot' },
  { key: 'player_walk', url: playerWalkUrl, group: 'boot', optional: true },
  // 皮肤变体位图（tools/gen_skin_variants.py PIL 预生成，运行时零开销）：
  // _dark=暗夜幽蝶 _azure=苍蓝极光；optional，加载失败渲染层回退默认位图
  { key: 'player_stand_dark', url: playerStandDarkUrl, group: 'boot', optional: true },
  { key: 'player_walk_dark', url: playerWalkDarkUrl, group: 'boot', optional: true },
  { key: 'player_stand_azure', url: playerStandAzureUrl, group: 'boot', optional: true },
  { key: 'player_walk_azure', url: playerWalkAzureUrl, group: 'boot', optional: true },
  // 独立角色：星辉魔女（紫发立绘对应的 Q 版战斗小人，非变体）
  { key: 'player_violet_stand', url: playerVioletStandUrl, group: 'boot', optional: true },
  { key: 'player_violet_walk', url: playerVioletWalkUrl, group: 'boot', optional: true },
  // 独立角色：霜雪圣女（银发冰蓝，PIL 变体先上，独立姿势图待网络恢复补）
  { key: 'player_frost_stand', url: playerFrostStandUrl, group: 'boot', optional: true },
  { key: 'player_frost_walk', url: playerFrostWalkUrl, group: 'boot', optional: true },
  // 三立绘（菜单三框展示）
  { key: 'portrait_frost', url: portraitFrostUrl, group: 'boot', optional: true },
];
