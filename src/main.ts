/**
 * 游戏主入口
 * 初始化引擎、注册场景、启动主循环
 */

import './style.css';
import { Game } from './core/Game.js';
import { BootScene } from './scenes/BootScene.js';
import { PlayScene } from './scenes/PlayScene.js';
import { GameConfig } from './config/GameConfig.js';

// 读取配置
const config = GameConfig.getInstance();

// 创建游戏实例（单例模式，全局唯一）
const game = new Game(config);

// 注册场景
game.scene.register('boot', BootScene);
game.scene.register('play', PlayScene);

// 启动：先跑 BootScene（加载资源），再自动切到 PlayScene
game.scene.start('boot');

// 暴露到 window 方便控制台调试（开发期）
(window as any).game = game;
