/**
 * 视差背景纯数学回归（方案F ENG-PARALLAX-01）
 *
 * 覆盖 ParallaxBackground 的可测纯函数：
 *   1. tileIndexRange — 任意 offset（含负）下瓦片区间必须完全覆盖 [0, span]
 *   2. tileIndexRange — offset 连续增大时区间端点单调不减、无跳变丢瓦
 *   3. mirrorParity  — 负索引奇偶正确，相邻索引奇偶交替（镜像无缝前提）
 *   4. 层偏移映射    — 相机右移（camX↑）时层向左移（offset↑ → 首瓦 x↓）
 *
 * 用法：node --experimental-strip-types tools/test-parallax.mjs
 * 退出码 0 = 全过
 */
import { tileIndexRange, mirrorParity, FAR_PARALLAX, NEAR_PARALLAX } from '../src/utils/ParallaxBackground.ts';

let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? '  ✅' : '  ❌'} ${name}${ok ? '' : ' — ' + extra}`);
  if (!ok) failures++;
}

/* 1. 覆盖性：区间内的瓦片并集必须盖住可见区 */
{
  const cases = [
    { offset: 0, size: 100, span: 400 },
    { offset: 37.5, size: 100, span: 400 },
    { offset: -250, size: 128, span: 640 },
    { offset: -0.001, size: 64, span: 375 },
    { offset: 9999.7, size: 280, span: 1080 },
    { offset: -9999.7, size: 280, span: 1920 },
  ];
  let ok = true;
  for (const c of cases) {
    const { start, end } = tileIndexRange(c.offset, c.size, c.span);
    const coveredFrom = start * c.size - c.offset;
    const coveredTo = end * c.size - c.offset;
    // 覆盖 [0, span]（屏幕可见区）
    if (!(coveredFrom <= 0 && coveredTo >= c.span)) {
      ok = false;
      console.log(`    case fail offset=${c.offset} size=${c.size} span=${c.span} cover=[${coveredFrom},${coveredTo}]`);
    }
  }
  check('tileIndexRange 覆盖可见区（含负 offset）', ok);
}

/* 2. 连续滚动无跳变：offset 步进时 start/end 只做 ±1 级变化 */
{
  let ok = true;
  let prev = null;
  for (let off = -500; off <= 500; off += 7) {
    const r = tileIndexRange(off, 100, 400);
    if (prev) {
      const ds = r.start - prev.start;
      const de = r.end - prev.end;
      if (Math.abs(ds) > 1 || Math.abs(de) > 1) {
        ok = false;
        console.log(`    jump at off=${off} ds=${ds} de=${de}`);
        break;
      }
    }
    prev = r;
  }
  check('tileIndexRange 连续滚动端点单调无跳变', ok);
}

/* 3. 镜像奇偶：负索引正确，相邻交替 */
{
  const expect = new Map([
    [-4, false], [-3, true], [-2, false], [-1, true],
    [0, false], [1, true], [2, false], [3, true],
  ]);
  let ok = true;
  for (const [i, want] of expect) {
    if (mirrorParity(i) !== want) {
      ok = false;
      console.log(`    parity(${i}) = ${mirrorParity(i)}, want ${want}`);
    }
  }
  // 相邻交替（镜像无缝前提）
  for (let i = -20; i < 20; i++) {
    if (mirrorParity(i) === mirrorParity(i + 1)) {
      ok = false;
      console.log(`    parity not alternating at ${i}`);
      break;
    }
  }
  check('mirrorParity 负索引正确且相邻交替', ok);
}

/* 4. 方向映射：camX↑ → 纹理点屏幕坐标 x↓（层向左移 = 反向偏移） */
{
  // 纹理固定点（瓦片 0 中心）的屏幕 x = 0.5*size - camX*parallax
  const size = 200;
  const xOf = (camX) => 0.5 * size - camX * FAR_PARALLAX;
  const x0 = xOf(0);
  const x1 = xOf(300); // 相机右移 300
  const x2 = xOf(-300); // 相机左移 300
  check(
    '相机右移 → 层向左移（反向偏移）',
    x1 < x0 && x2 > x0 && Math.abs((x0 - x1) - 300 * FAR_PARALLAX) < 1e-9,
    `x0=${x0.toFixed(1)} xRight=${x1.toFixed(1)} xLeft=${x2.toFixed(1)}`,
  );

  // 视差系数取值区间锁死（规格：远 0.3~0.4，近 0.8~1.0）
  check('FAR_PARALLAX ∈ [0.3,0.4]', FAR_PARALLAX >= 0.3 && FAR_PARALLAX <= 0.4, String(FAR_PARALLAX));
  check('NEAR_PARALLAX ∈ [0.8,1.0]', NEAR_PARALLAX >= 0.8 && NEAR_PARALLAX <= 1.0, String(NEAR_PARALLAX));
}

/* 5. 相对速度：远层位移 / 相机位移 = FAR_PARALLAX（纵深感的数学根） */
{
  const camDelta = 1000;
  const farDelta = camDelta * FAR_PARALLAX;
  const nearDelta = camDelta * NEAR_PARALLAX;
  check(
    '远层慢于近层（纵深）',
    farDelta < nearDelta && Math.abs(farDelta / camDelta - FAR_PARALLAX) < 1e-9,
    `far=${farDelta} near=${nearDelta} cam=${camDelta}`,
  );
}

console.log(failures === 0 ? '\n全部通过 ✅' : `\n${failures} 项失败 ❌`);
process.exit(failures === 0 ? 0 : 1);
