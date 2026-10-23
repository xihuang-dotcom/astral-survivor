import { Scene } from '../core/Scene.js';
import { platform } from '../platform/Platform.js';
import { ENEMY_TYPES, TIER_MULT } from '../config/enemies.js';
import { WEAPON_TYPES } from '../config/weapons.js';

/**
 * 游戏指南（局外图鉴）——枫岚需求：
 * 怪物种类/特性、星辰法球等武器技能、增益强化、擦弹机制的局外介绍。
 * 三个分页：怪物图鉴 / 武器技能 / 机制说明。点击底部按钮翻页，左上返回菜单。
 */
export class GuideScene extends Scene {
  public readonly sceneName = 'guide';
  private page = 0; // 0 怪物 / 1 武器 / 2 机制
  private readonly pageCount = 3;

  public init(): void {
    this.game.bus.on('scene_guide_click', this.handleClick);
  }

  public destroy(): void {
    // cleanup() 按前缀自动清
  }

  private handleClick = (cx: number, cy: number): void => {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    // 左上返回
    if (cx >= 12 && cx <= 92 && cy >= 12 && cy <= 48) {
      this.game.scene.start('menu');
      return;
    }
    // 底部翻页按钮
    const bw = 110, bh = 40, by = H - 64;
    const prevX = W / 2 - bw - 16;
    const nextX = W / 2 + 16;
    if (cy >= by && cy <= by + bh) {
      if (cx >= prevX && cx <= prevX + bw) {
        this.page = (this.page - 1 + this.pageCount) % this.pageCount;
      } else if (cx >= nextX && cx <= nextX + bw) {
        this.page = (this.page + 1) % this.pageCount;
      }
    }
  };

  public update(_dt: number): void {}

  public render(ctx: CanvasRenderingContext2D): void {
    const W = platform.screenWidth();
    const H = platform.screenHeight();
    ctx.fillStyle = '#14151b';
    ctx.fillRect(0, 0, W, H);

    // 标题
    ctx.fillStyle = '#f8f8f2';
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    const titles = ['📖 怪物图鉴', '📖 武器与技能', '📖 机制说明'];
    ctx.fillText(titles[this.page], W / 2, 42);

    // 返回按钮
    ctx.fillStyle = '#282a36';
    ctx.fillRect(12, 12, 80, 36);
    ctx.strokeStyle = '#6272a4';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(12, 12, 80, 36);
    ctx.fillStyle = '#f8f8f2';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('← 返回', 52, 35);

    ctx.textAlign = 'left';
    if (this.page === 0) this.renderMonsters(ctx);
    else if (this.page === 1) this.renderWeapons(ctx);
    else this.renderMechanics(ctx);

    // 底部翻页
    const bw = 110, bh = 40, by = H - 64;
    const prevX = W / 2 - bw - 16;
    const nextX = W / 2 + 16;
    for (const [x, label] of [
      [prevX, '◀ 上一页'],
      [nextX, '下一页 ▶'],
    ] as const) {
      ctx.fillStyle = '#bd93f9';
      ctx.fillRect(x, by, bw, bh);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + bw / 2, by + 26);
    }
    ctx.textAlign = 'left';
  }

  /* ---------- 页1：怪物图鉴 ---------- */
  private renderMonsters(ctx: CanvasRenderingContext2D): void {
    let y = 76;
    const x = 20;

    // 档位图例
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#ffd700';
    ctx.fillText('血量档位（同种怪分三档，看装饰识别）：', x, y);
    y += 20;
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#c9d1d9';
    ctx.fillText(`T0 普通=素体（HP×${TIER_MULT[0].hp}）｜T1 精英=小光环+光点（HP×${TIER_MULT[1].hp}）｜T2 精锐=小皇冠+星星（HP×${TIER_MULT[2].hp}）`, x, y);
    y += 26;

    const traits: Record<string, string> = {
      slime: '直线追击，量大管饱的杂兵潮',
      bat: '绕玩家环行走位，从侧面贴近',
      golem: '慢速高血坦克，贴脸伤害高',
      dasher: '蓄力预警后高速突刺（红圈+叹号）',
      spitter: '远程射手，毒液弹可擦弹积能量',
    };

    for (const e of ENEMY_TYPES) {
      if (y > platform.screenHeight() - 120) break;
      // 小图示：圆点代表体色
      ctx.beginPath();
      ctx.arc(x + 14, y + 4, 11, 0, Math.PI * 2);
      ctx.fillStyle = e.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#f8f8f2';
      ctx.fillText(`${e.name}`, x + 36, y + 2);
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(`HP ${e.hp}｜速度 ${e.speed}｜触碰伤害 ${e.damage}｜经验 ${e.expDrop}`, x + 36, y + 18);
      ctx.fillStyle = '#8be9fd';
      ctx.fillText(traits[e.id] ?? '', x + 36, y + 34);
      y += 52;
    }
  }

  /* ---------- 页2：武器与技能 ---------- */
  private renderWeapons(ctx: CanvasRenderingContext2D): void {
    let y = 82;
    const x = 20;

    const skills: Array<{ name: string; color: string; lines: string[] }> = [
      {
        name: `${WEAPON_TYPES.magicMissile.name}（初始主武器）`,
        color: WEAPON_TYPES.magicMissile.color,
        lines: [
          '手动瞄准：右半屏拖动连发 / 轻点单发（自动瞄准最近敌人）',
          '升级【连发】=同向平行多发，【伤害】【攻速】独立强化',
        ],
      },
      {
        name: WEAPON_TYPES.orbitalSpheres.name,
        color: WEAPON_TYPES.orbitalSpheres.color,
        lines: [
          '环绕自身的护体星球，贴身怪自动受击+击退',
          '升级【连发】加球数，是近身防御核心',
        ],
      },
      {
        name: WEAPON_TYPES.thunderStrike.name,
        color: WEAPON_TYPES.thunderStrike.color,
        lines: [
          '周期性天雷随机轰击怪群，清场大招',
          '升级【连发】加落点数，【伤害】提升劈击威力',
        ],
      },
      {
        name: '🌟 星辰爆发（被动）',
        color: '#ffd700',
        lines: [
          '擦弹积满星辰能量自动释放：全屏清弹+短暂无敌+回血（12+2×等级，封顶30）',
          '能量条见 HUD「⭐ 星辰」，攒满即放，无需操作',
        ],
      },
      {
        name: '🌀 擦弹（核心技巧）',
        color: '#ffe9a3',
        lines: [
          '敌弹从脚下金环内掠过（不撞红圈）即擦弹，+8 能量',
          '连击续 3 秒窗口：每 5 连击送能量金币，10 连击回血',
        ],
      },
    ];

    for (const s of skills) {
      ctx.fillStyle = s.color;
      ctx.fillRect(x, y - 12, 4, 34);
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#f8f8f2';
      ctx.fillText(s.name, x + 14, y);
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#9ca3af';
      s.lines.forEach((ln, i) => ctx.fillText(ln, x + 14, y + 18 + i * 16));
      y += 58;
    }
  }

  /* ---------- 页3：机制说明 ---------- */
  private renderMechanics(ctx: CanvasRenderingContext2D): void {
    let y = 82;
    const x = 20;
    const sections: Array<{ t: string; d: string[] }> = [
      {
        t: '⚡ 升级强化（三选一）',
        d: [
          '每次升级弹出 3 张卡，分四类：伤害强化 / 攻速强化 / 连发强化 / 生命·移速',
          '选完卡展示生效数值，点【确认继续】才恢复战斗——看清提升再走',
          '擦弹攒满能量触发星辰爆发：全屏清弹+短暂无敌+回血（12+2×等级，封顶30）',
        ],
      },
      {
        t: '💰 自动拾取',
        d: [
          '击杀怪物经验/金币即时入账+飘字，无需拾取',
          '金币可在菜单买天赋（局外永久）与皮肤',
          '皮肤改变主角外观（战斗内生效，Q 版小人随衣橱换装）',
        ],
      },
      {
        t: '👁 档位识别',
        d: [
          'T1 精英：头顶小光环+身侧光点，血条金色',
          'T2 精锐：小皇冠+环绕星星+金色光晕，血条橙红',
        ],
      },
      {
        t: '🎮 手机操作',
        d: [
          '左半屏拖动 = 移动；右半屏按住拖动 = 瞄准连发；轻点 = 单发',
          '瞄准时角色旁有小箭头指示方向，粉色圆环是攻击摇杆',
        ],
      },
      {
        t: '🏆 通关与解锁',
        d: ['存活到 Boss 登场并击败即通关', '通关自动解锁下一关，共 6 关，每关首领不同'],
      },
    ];

    for (const s of sections) {
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#ffd700';
      ctx.fillText(s.t, x, y);
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#c9d1d9';
      s.d.forEach((ln, i) => ctx.fillText(ln, x + 10, y + 18 + i * 16));
      y += 32 + s.d.length * 16;
    }
  }
}
