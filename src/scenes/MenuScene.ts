import { Scene } from '../core/Scene.js';
import { SaveManager } from '../core/SaveData.js';
import { SKINS } from '../config/skins.js';
import { STAGES } from '../config/stages.js';

type Tab = 'battle' | 'shop' | 'skins';

export class MenuScene extends Scene {
  private currentTab: Tab = 'battle';
  private selectedStage = 1;

  public init(): void {
    console.log('[MenuScene] 进入星界主菜单');
    this.setupInput();
  }

  private setupInput(): void {
    const handleClick = (clientX: number, clientY: number) => {
      const saveMgr = SaveManager.getInstance();
      const save = saveMgr.data;

      // 顶部导航栏切换
      const tabY = 60;
      const tabWidth = 90;
      const tabStartX = window.innerWidth / 2 - 145;

      const tabs: Tab[] = ['battle', 'shop', 'skins'];
      for (let i = 0; i < tabs.length; i++) {
        const tx = tabStartX + i * (tabWidth + 10);
        if (
          clientX >= tx &&
          clientX <= tx + tabWidth &&
          clientY >= tabY &&
          clientY <= tabY + 36
        ) {
          this.currentTab = tabs[i];
          return;
        }
      }

      // 1. 战斗选项卡操作
      if (this.currentTab === 'battle') {
        const startBtnW = 200;
        const startBtnH = 50;
        const startBtnX = (window.innerWidth - startBtnW) / 2;
        const startBtnY = window.innerHeight - 100;

        // 点击出击按钮
        if (
          clientX >= startBtnX &&
          clientX <= startBtnX + startBtnW &&
          clientY >= startBtnY &&
          clientY <= startBtnY + startBtnH
        ) {
          // 保存所选关卡并切入战斗
          (window as any)._selectedStageId = this.selectedStage;
          this.game.scene.start('play');
          return;
        }

        // 关卡选择切换
        const stageCardW = 160;
        const stageCardH = 90;
        const stageStartX = (window.innerWidth - (STAGES.length * (stageCardW + 16) - 16)) / 2;
        const stageY = 200;

        STAGES.forEach((stage, idx) => {
          const sx = stageStartX + idx * (stageCardW + 16);
          if (
            clientX >= sx &&
            clientX <= sx + stageCardW &&
            clientY >= stageY &&
            clientY <= stageY + stageCardH
          ) {
            if (stage.id <= save.unlockedStages) {
              this.selectedStage = stage.id;
            }
          }
        });
      }

      // 2. 天赋商会操作
      else if (this.currentTab === 'shop') {
        const talents = [
          { key: 'strength', name: '力量法则', cost: (save.talents.strength + 1) * 30 },
          { key: 'vitality', name: '生命潮汐', cost: (save.talents.vitality + 1) * 30 },
          { key: 'agility', name: '风灵之迅', cost: (save.talents.agility + 1) * 30 },
        ] as const;

        const rowW = Math.min(360, window.innerWidth * 0.9);
        const rowH = 64;
        const startY = 140;

        talents.forEach((t, idx) => {
          const ry = startY + idx * (rowH + 16);
          const rx = (window.innerWidth - rowW) / 2;
          const btnW = 80;
          const btnX = rx + rowW - btnW - 12;
          const btnY = ry + 16;
          const btnH = 32;

          // 点击购买天赋升级
          if (
            clientX >= btnX &&
            clientX <= btnX + btnW &&
            clientY >= btnY &&
            clientY <= btnY + btnH
          ) {
            if (save.gold >= t.cost) {
              save.gold -= t.cost;
              save.talents[t.key] += 1;
              saveMgr.save();
            }
          }
        });
      }

      // 3. 皮肤衣橱操作
      else if (this.currentTab === 'skins') {
        const skinList = Object.values(SKINS);
        const cardW = Math.min(360, window.innerWidth * 0.9);
        const cardH = 75;
        const startY = 130;

        skinList.forEach((skin, idx) => {
          const sy = startY + idx * (cardH + 14);
          const sx = (window.innerWidth - cardW) / 2;
          const btnW = 75;
          const btnX = sx + cardW - btnW - 14;
          const btnY = sy + 22;
          const btnH = 30;

          if (
            clientX >= btnX &&
            clientX <= btnX + btnW &&
            clientY >= btnY &&
            clientY <= btnY + btnH
          ) {
            const isUnlocked = save.unlockedSkins.includes(skin.id);
            if (isUnlocked) {
              // 装备
              save.currentSkin = skin.id;
              saveMgr.save();
            } else if (save.gold >= skin.price) {
              // 购买并装备
              save.gold -= skin.price;
              save.unlockedSkins.push(skin.id);
              save.currentSkin = skin.id;
              saveMgr.save();
            }
          }
        });
      }
    };

    window.addEventListener('click', (e) => handleClick(e.clientX, e.clientY));
    window.addEventListener('touchend', (e) => {
      if (e.changedTouches.length > 0) {
        handleClick(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    });
  }

  public update(_dt: number): void {}

  public render(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;

    // 背景底色
    ctx.fillStyle = '#14151b';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

    // 顶部标题与金币
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🌌 星界秘境 (Chrono Survivors)', 20, 38);

    // 金币显示
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1fa8c';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`💰 金币: ${save.gold}`, window.innerWidth - 20, 38);

    // 绘制标签切换栏 (出击 | 天赋殿堂 | 霓裳衣橱)
    this.renderTabs(ctx);

    // 渲染各页面内容
    if (this.currentTab === 'battle') this.renderBattleTab(ctx);
    else if (this.currentTab === 'shop') this.renderShopTab(ctx);
    else if (this.currentTab === 'skins') this.renderSkinsTab(ctx);
  }

  private renderTabs(ctx: CanvasRenderingContext2D): void {
    const tabY = 60;
    const tabWidth = 90;
    const tabStartX = window.innerWidth / 2 - 145;
    const tabs = [
      { key: 'battle', label: '出击' },
      { key: 'shop', label: '天赋' },
      { key: 'skins', label: '衣橱' },
    ] as const;

    tabs.forEach((tab, i) => {
      const tx = tabStartX + i * (tabWidth + 10);
      const active = this.currentTab === tab.key;

      ctx.fillStyle = active ? '#bd93f9' : '#282a36';
      ctx.fillRect(tx, tabY, tabWidth, 34);

      ctx.strokeStyle = active ? '#ff79c6' : '#44475a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx, tabY, tabWidth, 34);

      ctx.fillStyle = active ? '#ffffff' : '#9ca3af';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tab.label, tx + tabWidth / 2, tabY + 22);
    });
  }

  private renderBattleTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;

    ctx.fillStyle = '#f8f8f2';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('—— 挑选探索区域 ——', window.innerWidth / 2, 140);

    const stageCardW = 160;
    const stageCardH = 90;
    const stageStartX = (window.innerWidth - (STAGES.length * (stageCardW + 16) - 16)) / 2;
    const stageY = 175;

    STAGES.forEach((stage, idx) => {
      const sx = stageStartX + idx * (stageCardW + 16);
      const isUnlocked = stage.id <= save.unlockedStages;
      const isSelected = this.selectedStage === stage.id;

      ctx.fillStyle = isUnlocked ? (isSelected ? '#44475a' : '#21222c') : '#1e1f29';
      ctx.fillRect(sx, stageY, stageCardW, stageCardH);

      ctx.strokeStyle = isSelected ? '#50fa7b' : '#6272a4';
      ctx.lineWidth = isSelected ? 2.5 : 1;
      ctx.strokeRect(sx, stageY, stageCardW, stageCardH);

      ctx.fillStyle = isUnlocked ? '#ffffff' : '#6b7280';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(stage.name, sx + stageCardW / 2, stageY + 32);

      ctx.font = '11px sans-serif';
      ctx.fillStyle = isUnlocked ? '#8be9fd' : '#4b5563';
      ctx.fillText(isUnlocked ? `首领: ${stage.bossName}` : '🔒 需通关前置关卡', sx + stageCardW / 2, stageY + 58);
    });

    // 出击大按钮
    const btnW = 200;
    const btnH = 50;
    const bx = (window.innerWidth - btnW) / 2;
    const by = window.innerHeight - 100;

    ctx.fillStyle = '#ff79c6';
    ctx.fillRect(bx, by, btnW, btnH);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, btnW, btnH);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('踏入秘境 (START)', bx + btnW / 2, by + 32);
  }

  private renderShopTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    const talents = [
      { key: 'strength', name: '力量法则', desc: '开局武器伤害永久提升', lv: save.talents.strength, cost: (save.talents.strength + 1) * 30 },
      { key: 'vitality', name: '生命潮汐', desc: '开局生命上限 +20', lv: save.talents.vitality, cost: (save.talents.vitality + 1) * 30 },
      { key: 'agility', name: '风灵之迅', desc: '开局移动速度永久提升', lv: save.talents.agility, cost: (save.talents.agility + 1) * 30 },
    ];

    const rowW = Math.min(360, window.innerWidth * 0.9);
    const rowH = 64;
    const startY = 130;

    talents.forEach((t, idx) => {
      const ry = startY + idx * (rowH + 16);
      const rx = (window.innerWidth - rowW) / 2;

      ctx.fillStyle = '#21222c';
      ctx.fillRect(rx, ry, rowW, rowH);
      ctx.strokeStyle = '#44475a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(rx, ry, rowW, rowH);

      // 名称与等级
      ctx.fillStyle = '#50fa7b';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${t.name} (Lv.${t.lv})`, rx + 14, ry + 26);

      ctx.fillStyle = '#9ca3af';
      ctx.font = '12px sans-serif';
      ctx.fillText(t.desc, rx + 14, ry + 48);

      // 购买按钮
      const btnW = 80;
      const btnX = rx + rowW - btnW - 12;
      const btnY = ry + 16;
      const btnH = 32;

      const canAfford = save.gold >= t.cost;
      ctx.fillStyle = canAfford ? '#bd93f9' : '#44475a';
      ctx.fillRect(btnX, btnY, btnW, btnH);

      ctx.fillStyle = canAfford ? '#ffffff' : '#9ca3af';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`💰 ${t.cost}`, btnX + btnW / 2, btnY + 20);
    });
  }

  private renderSkinsTab(ctx: CanvasRenderingContext2D): void {
    const save = SaveManager.getInstance().data;
    const skinList = Object.values(SKINS);

    const cardW = Math.min(360, window.innerWidth * 0.9);
    const cardH = 75;
    const startY = 125;

    skinList.forEach((skin, idx) => {
      const sy = startY + idx * (cardH + 14);
      const sx = (window.innerWidth - cardW) / 2;
      const isEquipped = save.currentSkin === skin.id;
      const isUnlocked = save.unlockedSkins.includes(skin.id);

      ctx.fillStyle = isEquipped ? '#2e303e' : '#21222c';
      ctx.fillRect(sx, sy, cardW, cardH);
      ctx.strokeStyle = isEquipped ? '#ff79c6' : '#44475a';
      ctx.lineWidth = isEquipped ? 2 : 1;
      ctx.strokeRect(sx, sy, cardW, cardH);

      // 皮肤颜色指示小圆点
      ctx.beginPath();
      ctx.arc(sx + 24, sy + cardH / 2, 10, 0, Math.PI * 2);
      ctx.fillStyle = skin.hairColor;
      ctx.fill();

      // 标题与描述
      ctx.fillStyle = '#f8f8f2';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(skin.name, sx + 44, sy + 28);

      ctx.fillStyle = '#9ca3af';
      ctx.font = '12px sans-serif';
      ctx.fillText(skin.desc, sx + 44, sy + 52);

      // 按钮状态
      const btnW = 75;
      const btnX = sx + cardW - btnW - 14;
      const btnY = sy + 22;
      const btnH = 30;

      if (isEquipped) {
        ctx.fillStyle = '#50fa7b';
        ctx.fillRect(btnX, btnY, btnW, btnH);
        ctx.fillStyle = '#1e1f29';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('已佩戴', btnX + btnW / 2, btnY + 20);
      } else if (isUnlocked) {
        ctx.fillStyle = '#bd93f9';
        ctx.fillRect(btnX, btnY, btnW, btnH);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('装配', btnX + btnW / 2, btnY + 20);
      } else {
        const canBuy = save.gold >= skin.price;
        ctx.fillStyle = canBuy ? '#e2b342' : '#44475a';
        ctx.fillRect(btnX, btnY, btnW, btnH);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`💰 ${skin.price}`, btnX + btnW / 2, btnY + 20);
      }
    });
  }

  public destroy(): void {}
}
