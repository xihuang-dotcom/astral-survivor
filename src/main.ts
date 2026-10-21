/**
 * 游戏主入口
 * 初始化引擎、注册场景、启动主循环
 */

import './style.css';
import { Game } from './core/Game.js';
import { BootScene } from './scenes/BootScene.js';
import { NoticeScene } from './scenes/NoticeScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { PlayScene } from './scenes/PlayScene.js';
import { GuideScene } from './scenes/GuideScene.js';
import { GameConfig } from './config/GameConfig.js';

const config = GameConfig.getInstance();
const game = new Game(config);

// 注册所有场景
game.scene.register('boot', BootScene);
game.scene.register('notice', NoticeScene);
game.scene.register('menu', MenuScene);
game.scene.register('play', PlayScene);
game.scene.register('guide', GuideScene);

// 启动流程：boot（加载）→ notice（健康游戏忠告，运营规范 2.6.2 强制）→ menu → play
game.scene.start('boot');

// 调试挂载：用 globalThis 而非 window——小程序环境没有 window，
// 直接写 window 会在启动第一行就 ReferenceError（2026-10-16 真机预验发现）
(globalThis as any).game = game;
