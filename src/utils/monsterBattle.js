// 🌟 打怪模式（識字量、乘法共用）：關卡規劃、戰鬥狀態、禮包抽獎，全部是純函式，方便測試

export const MAX_HEARTS = 5;

// n 題分成幾隻小怪＋一隻王：王拿約四分之一，剩下的平均分給最多 3 隻小怪
export const planStages = (n) => {
  if (n <= 1) return [Math.max(1, n)];
  const boss = Math.max(1, Math.ceil(n / 4));
  const rest = n - boss;
  const count = Math.min(3, rest);
  const sizes = Array.from({ length: count }, (_, i) => Math.floor(rest / count) + (i < rest % count ? 1 : 0));
  return [...sizes, boss];
};

// 戰鬥狀態：stage 第幾隻怪（最後一隻是王）、hp 怪物血量、hearts 勇者愛心
// status：fight 戰鬥中、cleared 這隻打倒／逃走了、won 打倒王、lost 愛心歸零
// fx／fxKey：最近一次的動畫（hit 勇者攻擊、miss 怪物攻擊、enter 怪物登場、flee 怪物逃走）
export const newFight = (monsters, firstHp) => ({
  monsters, stage: 0, hp: firstHp, maxHp: firstHp, hearts: MAX_HEARTS, status: 'fight', fx: 'enter', fxKey: 0,
});

const isLastStage = (f) => f.stage === f.monsters.length - 1;

// damage 2 = 速度爆擊（crit 讓畫面顯示「爆擊！」）
export const fightHit = (f, damage = 1) => {
  const hp = Math.max(0, f.hp - damage);
  return { ...f, hp, crit: damage > 1, fx: 'hit', fxKey: f.fxKey + 1, status: hp > 0 ? 'fight' : isLastStage(f) ? 'won' : 'cleared' };
};

export const fightMiss = (f) => {
  const hearts = f.hearts - 1;
  return { ...f, hearts, crit: false, fx: 'miss', fxKey: f.fxKey + 1, status: hearts > 0 ? 'fight' : 'lost' };
};

// 識字量的小怪：分到的字都答完了但還有血（有字答錯被帶去王那裡），小怪逃走
export const fightFlee = (f) => ({ ...f, fx: 'flee', fxKey: f.fxKey + 1, status: 'cleared' });

export const fightNext = (f, hp) => ({
  ...f, stage: f.stage + 1, hp, maxHp: hp, status: 'fight', fx: 'enter', fxKey: f.fxKey + 1,
});

// 🎁 禮包 1～30 金幣：小額常見、大獎稀有（1～10：70%、11～20：25%、21～30：5%）
export const GIFT_TIERS = [
  { min: 1, max: 10, chance: 0.7 },
  { min: 11, max: 20, chance: 0.25 },
  { min: 21, max: 30, chance: 0.05 },
];
export const rollGift = (rand = Math.random) => {
  let r = rand();
  const tier = GIFT_TIERS.find(t => (r -= t.chance) < 0) || GIFT_TIERS[GIFT_TIERS.length - 1];
  return tier.min + Math.min(tier.max - tier.min, Math.floor(rand() * (tier.max - tier.min + 1)));
};
