// 🌟 精熟追蹤（純函式）：每題乘法的對錯與秒數、弱點題、學生自己的答題速度、速度爆擊
// 存在學生的 users 文件：mathFacts.{7x8} = { n 作答次數, w 答錯次數, s 總毫秒, weak 是否弱點, ok 連續又對又快次數 }
//                     speed.{basic|advanced|vocab} = { avg 平均答對毫秒, n 樣本數 }

export const MS_CAP = 30000;        // 單題最多算 30 秒，避免孩子離開座位把平均拉壞
export const MIN_SAMPLES = 8;       // 累積幾題答對後才開始判斷爆擊、太慢
export const SLOW_RATIO = 2;        // 答對但超過自己平均 2 倍 → 算弱點
export const CLEAR_STREAK = 2;      // 弱點要連續 2 次又對又快才移除
export const CRIT_RATIO = { math: 0.75, vocab: 1 }; // 比自己平均快多少算爆擊（識字比較寬鬆）
export const CRIT_DAMAGE = 2;

// 7×8 和 8×7 算同一題
export const factKey = (a, b) => (a <= b ? `${a}x${b}` : `${b}x${a}`);
export const parseFact = (key) => key.split('x').map(Number);
export const factLevel = (key) => (parseFact(key).some(n => n >= 10) ? 'advanced' : 'basic');

const cap = (ms) => Math.round(Math.max(0, Math.min(ms, MS_CAP)));

// 平均答對速度：前 10 題用一般平均，之後慢慢跟上最近的表現
export const updateSpeed = (speed, ms) => {
  const t = cap(ms);
  const n = (speed?.n || 0) + 1;
  const avg = speed?.n ? speed.avg + (t - speed.avg) * Math.max(0.1, 1 / n) : t;
  return { avg: Math.round(avg), n };
};

const hasBaseline = (speed) => Boolean(speed && speed.n >= MIN_SAMPLES && speed.avg > 0);
export const isCrit = (speed, ms, kind) => hasBaseline(speed) && cap(ms) < speed.avg * CRIT_RATIO[kind];
export const isSlow = (speed, ms) => hasBaseline(speed) && cap(ms) > speed.avg * SLOW_RATIO;

export const updateFact = (rec, correct, ms, speed) => {
  const t = cap(ms);
  let weak = Boolean(rec?.weak);
  let ok = rec?.ok || 0;
  if (!correct || isSlow(speed, t)) {
    weak = true;
    ok = 0;
  } else if (weak) {
    ok += 1;
    if (ok >= CLEAR_STREAK) { weak = false; ok = 0; }
  }
  return { n: (rec?.n || 0) + 1, w: (rec?.w || 0) + (correct ? 0 : 1), s: (rec?.s || 0) + t, weak, ok };
};

// 這個關卡的弱點題，錯越多越前面
export const weakFacts = (facts, level) => Object.entries(facts || {})
  .filter(([key, r]) => r.weak && factLevel(key) === level)
  .sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)
  .map(([key]) => key);

// 教師端：全班加總，錯誤率高的在前，一樣就比平均秒數
export const hardestFacts = (students, limit = 10, minAttempts = 3) => {
  const sum = {};
  for (const st of students) {
    for (const [key, r] of Object.entries(st.mathFacts || {})) {
      const t = (sum[key] ||= { key, n: 0, w: 0, s: 0, kids: 0 });
      t.n += r.n || 0;
      t.w += r.w || 0;
      t.s += r.s || 0;
      t.kids += 1;
    }
  }
  return Object.values(sum)
    .filter(t => t.n >= minAttempts)
    .map(t => ({ ...t, wrongRate: t.w / t.n, avgSec: t.s / t.n / 1000 }))
    .sort((a, b) => b.wrongRate - a.wrongRate || b.avgSec - a.avgSec)
    .slice(0, limit);
};

// 計時用（事件處理裡呼叫）
export const nowMs = () => performance.now();
