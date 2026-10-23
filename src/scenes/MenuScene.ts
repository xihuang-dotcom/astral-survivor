import { Scene } from '../core/Scene.js';
import { SaveManager } from '../core/SaveData.js';
import { platform } from '../platform/Platform.js';
import { SKINS } from '../config/skins.js';
import { STAGES } from '../config/stages.js';
import { AssetManager } from '../core/AssetManager.js';

type Tab = 'battle' | 'shop' | 'skins';

export class MenuScene extends Scene {
  public readonly sceneName = 'menu';
  private currentTab: Tab = 'battle';
  private selectedStage = 1;

  public init(): void {
    console.log('[MenuScene] 进入星界主菜单');
    // 点击由 Game.bindClicks 统一派发为 scene_menu_click
    // 场景切换时 SceneManager 会先调 cleanup() 清掉此前缀订阅，不泄漏
    this.game.bus.on('scene_menu_click', this.handleClick);
  }

  public destroy(): void {
    // 事件清理走 cleanup()（按 scene_menu_ 前缀清除），此处无需手动处理
  }

  private handleClick = (cx: number, cy: number): void => {
    const saveMgr = SaveManager.getInstance();
    const save = saveMgr.data;

    // 顶部导航栏切换（第 4 个"指南"直接跳 GuideScene）
    // 4 按钮统一缩窄（74px），窄屏不溢出
    const tabY = 60, tabWidth = 74, tabGap = 8;
    const tabStartX = platform.screenWidth() / 2 - (4 * tabWidth + 3 * tabGap) / 2;
    const tabs: Tab[] = ['battle', 'shop', 'skins'];
    for (let i = 0; i < tabs.length; i++) {
      const tx = tabStartX + i * (tabWidth + tabGap);
      if (cx >= tx && cx <= tx + tabWidth && cy >= tabY && cy <= tabY + 36) {
        this.currentTab = tabs[i];
        return;
      }
    }
    // 指南按钮（第 4 格）
    const gx = tabStartX + 3 * (tabWidth + tabGap);
    if (cx >= gx && cx <= gx + tabWidth && cy >= tabY && cy <= tabY + 36) {
      this.game.scene.start('guide');
      return;
    }

    // 1. 出击页：选关卡 + 开始战斗
    if (this.currentTab === 'battle') {
      const sw = 200, sh = 50;
      const sx = (platform.screenWidth() - sw) / 2, sy = platform.screenHeight() - 100;
      if (cx >= sx && cx <= sx + sw && cy >= sy && cy <= sy + sh) {
        this.game.context.selectedStageId = this.selectedStage;
        this.game.scene.start('play');
        return;
      }
      const cW = 150, cH = 84, cols = 3;
      const gap = 12;
      const gridW = cols * cW + (cols - 1) * gap;
      const startX = (platform.screenWidth() - gridW) / 2;
      const startY = 175;
      STAGES.forEach((stage, idx) => {
        const col = idx % cols, row = Math.floor(idx / cols);
        const rx = startX + col * (cW + gap);
        const ry = startY + row * (cH + gap);
        if (cx >= rx && cx <= rx + cW && cy >= ry && cy <= ry + cH && stage.id <= save.unlockedStages) {
          this.selectedStage = stage.id;
        }
      });
    }
    // 2. 天赋商会：局外永久加点
    else if (this.currentTab === 'shop') {
      const items = [
        { key: 'strength', cost: (save.talents.strength + 1) * 30 },
        { key: 'vitality', cost: (save.talents.vitality + 1) * 30 },
        { key: 'agility', cost: (save.talents.agility + 1) * 30 },
      ] as const;
      const rw = Math.min(360, platform.screenWidth() * 0.9), rh = 64, sy = 140;
      items.forEach((t, idx) => {
        const ry = sy + idx * (rh + 16), rx = (platform.screenWidth() - rw) / 2;
        const bw = 80, bx = rx + rw - bw - 12, by = ry + 16, bh = 32;
        if (cx >= bx && cx <= bx + bw && cy >= by && cy <= by + bh && save.gold >= t.cost) {
          save.gold -= t.cost;
          saveMgr.data.talents[t.key] += 1;
          saveMgr.save();
        }
      });
    }
    // 3. 霓裳衣橱：皮肤购买 / 装配
    else if (this.currentTab === 'skins') {
      const slw = Math.min(360, platform.screenWidth() * 0.9), slh = 75, sy = 130;
      Object.values(SKINS).forEach((skin, idx) => {
        const slx = (platform.screenWidth() - slw) / 2;
        const sry = sy + idx * (slh + 14);
        const bw = 75, bx = slx + slw - bw - 14, by = sry + 22, bh = 30;
        if (cx >= bx && cx <= bx + bw && cy >= by && cy <= by + bh) {
          if (save.unlockedSkins.includes(skin.id)) {
            save.currentSkin = skin.id;
            saveMgr.save();
          } else if (save.gold >= skin.price) {
            save.gold -= skin.price;
            save.unlockedSkins.push(skin.id);
            save.currentSkin = skin.id;
            saveMgr.save();
          }
        }
      });
    }
  };

  /* ========== 渲染 ========== */
  public update(_dt: number): void {}

  public render(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    ctx.fillStyle = '#14151b';
    ctx.fillRect(0, 0, platform.screenWidth(), platform.screenHeight());

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    // 标题两行拆分（原单行中英混排在窄屏溢出并压住金币，见截图 1）
    ctx.fillText('星界幸存者', 20, 32);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText('Star Realm Survivors', 20, 50);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1fa8c';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`💰 ${save.gold}`, platform.screenWidth() - 16, 34);

    this.renderTabs(ctx);
    if (this.currentTab === 'battle') {
      this.renderBattleTab(ctx);
      this.renderHeroPortrait(ctx);
    }
    else if (this.currentTab === 'shop') this.renderShopTab(ctx);
    else this.renderSkinsTab(ctx);
  }

  /**
   * 菜单主视觉：三角色立绘金框并排展示（樱粉见习生/星辉魔女/霜雪圣女）。
   * 宽驱动尺寸：三框横排不重叠；无图跳过对应框，不留空白。
   */
  private renderHeroPortrait(ctx: CanvasRenderingContext2D): void {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    const bandTop = 367;
    const bandBottom = H - 112;
    const availH = bandBottom - bandTop;
    if (availH < 110) return;

    const imgs = [
      this.game.assets.get('portrait_hero'),
      this.game.assets.get('portrait_frost'),
      this.game.assets.get('portrait_battle'),
    ];

    // 三框横排：宽驱动（W 有限，按剩余宽度均分），间隙 8
    const gap = 8;
    const margin = 18;
    const availW = W - margin * 2 - gap * 2;
    let frameW = Math.min(availW / 3, (availH * 2) / 3, 130);
    const frameH = frameW * 1.5; // 2:3 立绘比例
    if (frameH > availH) {
      const k = availH / frameH;
      frameW *= k;
    }
    const fh = frameW * 1.5;
    const totalW = frameW * 3 + gap * 2;
    const x0 = (W - totalW) / 2;
    const fy = bandTop + (availH - fh) / 2;

    for (let i = 0; i < 3; i++) {
      const img = imgs[i];
      const fx = x0 + i * (frameW + gap);
      if (!img) continue;
      ctx.save();
      AssetManager.roundRectPath(ctx, fx, fy, frameW, fh, 8);
      ctx.clip();
      AssetManager.drawImageCover(ctx, img, fx, fy, frameW, fh);
      ctx.restore();
      // 金边画框
      ctx.strokeStyle = '#FFC94D';
      ctx.lineWidth = 2.5;
      AssetManager.roundRectPath(ctx, fx, fy, frameW, fh, 8);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(201, 166, 255, 0.25)';
      ctx.lineWidth = 1;
      AssetManager.roundRectPath(ctx, fx + 3, fy + 3, frameW - 6, fh - 6, 6);
      ctx.stroke();
    }
  }

  private renderTabs(ctx: CanvasRenderingContext2D): void {
    const tabY = 60, tw = 74, gap = 8;
    const sx0 = platform.screenWidth() / 2 - (4 * tw + 3 * gap) / 2;
    const tabs = [
      { key: 'battle', label: '出击' },
      { key: 'shop', label: '天赋' },
      { key: 'skins', label: '衣橱' },
    ] as const;
    tabs.forEach((tab, i) => {
      const tx = sx0 + i * (tw + gap);
      const active = this.currentTab === tab.key;
      ctx.fillStyle = active ? '#bd93f9' : '#282a36';
      ctx.fillRect(tx, tabY, tw, 34);
      ctx.strokeStyle = active ? '#ff79c6' : '#44475a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx, tabY, tw, 34);
      ctx.fillStyle = active ? '#ffffff' : '#9ca3af';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tab.label, tx + tw / 2, tabY + 22);
    });
    // 第 4 格：指南入口
    const gx = sx0 + 3 * (tw + gap);
    ctx.fillStyle = '#282a36';
    ctx.fillRect(gx, tabY, tw, 34);
    ctx.strokeStyle = '#6272a4';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gx, tabY, tw, 34);
    ctx.fillStyle = '#8be9fd';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('指南', gx + tw / 2, tabY + 22);
    ctx.textAlign = 'left';
  }

  private renderBattleTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    ctx.fillStyle = '#f8f8f2';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('—— 挑选探索区域 ——', platform.screenWidth() / 2, 140);

    const cW = 150, cH = 84, cols = 3;
    const gap = 12;
    const gridW = cols * cW + (cols - 1) * gap;
    const startX = (platform.screenWidth() - gridW) / 2;
    const startY = 175;
    STAGES.forEach((stage, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols);
      const sx = startX + col * (cW + gap);
      const sy = startY + row * (cH + gap);
      const unlocked = stage.id <= save.unlockedStages;
      const sel = this.selectedStage === stage.id;
      ctx.fillStyle = unlocked ? (sel ? '#44475a' : '#21222c') : '#1e1f29';
      ctx.fillRect(sx, sy, cW, cH);
      ctx.strokeStyle = sel ? '#50fa7b' : '#6272a4';
      ctx.lineWidth = sel ? 2.5 : 1;
      ctx.strokeRect(sx, sy, cW, cH);
      ctx.fillStyle = unlocked ? '#ffffff' : '#6b7280';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      // 关卡名过长自动缩字号（防溢出卡片）
      let nameSize = 13;
      while (ctx.measureText(stage.name).width > cW - 12 && nameSize > 9) {
        nameSize -= 1;
        ctx.font = `bold ${nameSize}px sans-serif`;
      }
      ctx.fillText(stage.name, sx + cW / 2, sy + 30);
      ctx.font = '10px sans-serif';
      ctx.fillStyle = unlocked ? '#8be9fd' : '#4b5563';
      ctx.fillText(unlocked ? `首领: ${stage.bossName}` : '🔒 需通关前置关卡', sx + cW / 2, sy + 54);
    });

    const bw = 200, bh = 50;
    const bx = (platform.screenWidth() - bw) / 2, by = platform.screenHeight() - 100;
    ctx.fillStyle = '#ff79c6';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('踏入秘境 (START)', bx + bw / 2, by + 32);
  }

  private renderShopTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    const talents = [
      { key: 'strength', name: '力量法则', desc: '开局武器伤害永久提升', lv: save.talents.strength, cost: (save.talents.strength + 1) * 30 },
      { key: 'vitality', name: '生命潮汐', desc: '开局生命上限 +20', lv: save.talents.vitality, cost: (save.talents.vitality + 1) * 30 },
      { key: 'agility', name: '风灵之迅', desc: '开局移动速度永久提升', lv: save.talents.agility, cost: (save.talents.agility + 1) * 30 },
    ];
    const rw = Math.min(360, platform.screenWidth() * 0.9), rh = 64, sy = 130;
    talents.forEach((t, idx) => {
      const ry = sy + idx * (rh + 16), rx = (platform.screenWidth() - rw) / 2;
      ctx.fillStyle = '#21222c';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#44475a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#50fa7b';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${t.name} (Lv.${t.lv})`, rx + 14, ry + 26);
      ctx.fillStyle = '#9ca3af';
      ctx.font = '12px sans-serif';
      ctx.fillText(t.desc, rx + 14, ry + 48);
      const bw = 80, bx = rx + rw - bw - 12, by = ry + 16, bh = 32;
      const can = save.gold >= t.cost;
      ctx.fillStyle = can ? '#bd93f9' : '#44475a';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = can ? '#ffffff' : '#9ca3af';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`💰 ${t.cost}`, bx + bw / 2, by + 20);
    });
  }

  private renderSkinsTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    const slh = 75, sy0 = 125, slw = Math.min(360, platform.screenWidth() * 0.9);
    Object.values(SKINS).forEach((skin, idx) => {
      const sy = sy0 + idx * (slh + 14), sx = (platform.screenWidth() - slw) / 2;
      const equipped = save.currentSkin === skin.id;
      const unlocked = save.unlockedSkins.includes(skin.id);
      ctx.fillStyle = equipped ? '#2e303e' : '#21222c';
      ctx.fillRect(sx, sy, slw, slh);
      ctx.strokeStyle = equipped ? '#ff79c6' : '#44475a';
      ctx.lineWidth = equipped ? 2 : 1;
      ctx.strokeRect(sx, sy, slw, slh);
      ctx.beginPath();
      ctx.arc(sx + 24, sy + slh / 2, 10, 0, Math.PI * 2);
      ctx.fillStyle = skin.hairColor;
      ctx.fill();
      ctx.fillStyle = '#f8f8f2';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(skin.name, sx + 44, sy + 28);
      ctx.fillStyle = '#9ca3af';
      ctx.font = '12px sans-serif';
      ctx.fillText(skin.desc, sx + 44, sy + 52);
      const bw = 75, bx = sx + slw - bw - 14, by = sy + 22, bh = 30;
      if (equipped) {
        ctx.fillStyle = '#50fa7b';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#1e1f29';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('已佩戴', bx + bw / 2, by + 20);
      } else if (unlocked) {
        ctx.fillStyle = '#bd93f9';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('装配', bx + bw / 2, by + 20);
      } else {
        const can = save.gold >= skin.price;
        ctx.fillStyle = can ? '#e2b342' : '#44475a';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`💰 ${skin.price}`, bx + bw / 2, by + 20);
      }
    });
  }
}
