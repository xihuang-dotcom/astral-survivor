/**
 * 游戏主入口
 * 初始化引擎、注册场景、启动主循环
 */

import './style.css';
import { Game } from './core/Game.js';
import { BootScene } from './scenes/BootScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { PlayScene } from './scenes/PlayScene.js';
import { GameConfig } from './config/GameConfig.js';

const config = GameConfig.getInstance();
const game = new Game(config);

// 注册所有场景
game.scene.register('boot', BootScene);
game.scene.register('menu', MenuScene);
game.scene.register('play', PlayScene);

// 启动流程：boot 场景初始化后进入 menu 主菜单
game.scene.start('boot');

// 调试挂载：用 globalThis 而非 window——小程序环境没有 window，
// 直接写 window 会在启动第一行就 ReferenceError（2026-10-16 真机预验发现）
(globalThis as any).game = game;
