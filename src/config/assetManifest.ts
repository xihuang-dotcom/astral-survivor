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
import type { AssetSpec } from '../core/AssetManager.js';

export const ASSET_MANIFEST: AssetSpec[] = [
  // P0 三张锁定位图：关1背景 + 菜单主立绘 + 战斗姿态副视觉
  { key: 'bg_star', url: bgStarUrl, group: 'boot' },
  { key: 'portrait_hero', url: portraitHeroUrl, group: 'boot' },
  { key: 'portrait_battle', url: portraitBattleUrl, group: 'boot', optional: true },
  // 主角形象 A：Q版战斗小人（色键抠图 PNG，player_stand 默认/ player_walk 移动）
  { key: 'player_stand', url: playerStandUrl, group: 'boot' },
  { key: 'player_walk', url: playerWalkUrl, group: 'boot', optional: true },
];
