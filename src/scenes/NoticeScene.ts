import { Scene } from '../core/Scene.js';
import { platform } from '../platform/Platform.js';

/**
 * 健康游戏忠告启动页（微信小游戏运营规范 2.6.2）
 * 规范要求：游戏开始前必须在画面显著位置全文登载《健康游戏忠告》。
 * 链路：Boot → Notice（本页，2.5s 自动或点击跳过）→ Menu。
 * 文案一个字符都不能改（规范原文），顺序不能乱。
 */
const HEALTH_NOTICE_LINES = [
  '抵制不良游戏，拒绝盗版游戏。',
  '注意自我保护，谨防受骗上当。',
  '适度游戏益脑，沉迷游戏伤身。',
  '合理安排时间，享受健康生活。',
];

/** 适龄提示（按游戏内容如实填写：割草战斗、无血腥表现，定 12+；枫岚可调整） */
const AGE_RATING = '适龄提示：本游戏适合 12 岁及以上玩家';

/**
 * ICP 备案号占位。
 * TODO(枫岚)：备案通过后把真实备案号填进来（形如 '京ICP备2026XXXXXX号-X'），
 * 留空时本页不展示备案号行——正式对外发布前必须填（游戏小程序备案后续要求）。
 */
const ICP_NUMBER = '';

/** 自动进入主菜单的时间（秒）。期间任意点击可跳过 */
const AUTO_DISMISS_SEC = 2.5;
/** 点击响应延迟（秒）：防开机瞬间手滑误触 */
const SKIP_DEBOUNCE_SEC = 0.3;

export class NoticeScene extends Scene {
  public readonly sceneName = 'notice';

  private elapsed = 0;
  private switched = false;

  public init(): void {
    console.log('[NoticeScene] 健康游戏忠告展示中');
    if (ICP_NUMBER === '') {
      console.warn('[NoticeScene] 备案号未填写：正式对外发布前必须补充（ICP_NUMBER 常量）');
    }
    // 点击跳过由 Game.bindClicks 统一派发为 scene_notice_click（与 menu/play 同一机制）
    this.game.bus.on('scene_notice_click', this.handleClick);
  }

  public update(dt: number): void {
    this.elapsed += dt;
    if (!this.switched && this.elapsed >= AUTO_DISMISS_SEC) {
      this.goMenu();
    }
  }

  private handleClick = (): void => {
    if (this.switched) return;
    if (this.elapsed < SKIP_DEBOUNCE_SEC) return; // 防误触
    this.goMenu();
  };

  private goMenu(): void {
    if (this.switched) return;
    this.switched = true;
    this.game.scene.start('menu');
  }

  public render(ctx: CanvasRenderingContext2D): void {
    const w = platform.screenWidth();
    const h = platform.screenHeight();

    // 白底黑字：规范示例样式，保证忠告文字清晰醒目
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#111111';

    // 标题
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('健康游戏忠告', w / 2, h * 0.28);

    // 忠告全文（规范原文，逐句一行的顺序即规范顺序）
    ctx.font = '15px sans-serif';
    HEALTH_NOTICE_LINES.forEach((line, i) => {
      ctx.fillText(line, w / 2, h * 0.38 + i * 34);
    });

    // 适龄提示
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#444444';
    ctx.fillText(AGE_RATING, w / 2, h * 0.38 + HEALTH_NOTICE_LINES.length * 34 + 26);

    // 备案号（已备案后展示；未填则不渲染该行）
    if (ICP_NUMBER !== '') {
      ctx.fillText(ICP_NUMBER, w / 2, h * 0.38 + HEALTH_NOTICE_LINES.length * 34 + 48);
    }

    // 跳过提示：1 秒后才浮现，避免遮挡忠告阅读
    if (this.elapsed >= 1) {
      ctx.font = '12px sans-serif';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillText('点击任意处继续', w / 2, h * 0.86);
    }
  }

  public destroy(): void {
    console.log('[NoticeScene] 卸载完成');
  }
}
