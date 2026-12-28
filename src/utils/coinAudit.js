import { SHOP_ITEMS } from '../data/shopItems';
import { STICKER_PACKS, packItemId } from '../data/stickers';

// 🌟 金幣對帳（純函式）
// 異動紀錄 2026/12/22 才開始記；更早的只能從其他有留下來的資料反推：
//   測驗場次 quiz_sessions、搶答對抗 battles、作業發放帳本 hw_ledger、作答紀錄 quiz_logs、目前擁有的物品
// 總獲得＝現有金幣＋買東西花掉的（老師扣掉、作業收回、不明原因減少的，都已經不在裡面）

const PRICES = new Map([
  ...SHOP_ITEMS.map(i => [i.id, { name: i.name, price: i.price }]),
  ...STICKER_PACKS.map(p => [packItemId(p.id), { name: `貼圖「${p.name}」`, price: p.price }]),
]);

// 擁有的物品：owned_items 一律往後加，所以順序就是購買順序
export const purchasesOf = (user) => [...new Set(user.owned_items || [])]
  .map(id => ({ id, name: PRICES.get(id)?.name || `已下架的物品（${id}）`, price: PRICES.get(id)?.price ?? 0 }))
  .filter(i => i.price > 0 || !PRICES.has(i.id));

export const totalsOf = (user) => {
  const coins = user.coins || 0;
  const spent = purchasesOf(user).reduce((s, i) => s + i.price, 0);
  return { coins, spent, earned: coins + spent };
};

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);
const localDay = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// 測驗、搶答、作業各有自己的完整紀錄，異動紀錄裡同樣的那幾筆就不要再算一次
const isQuizLog = (l) => /(正式測驗|練習)$/.test(l.reason || '');
const isBattleLog = (l) => (l.reason || '').startsWith('搶答對抗獎勵');
const isHomeworkLog = (l) => (l.reason || '').startsWith('作業金幣');

export const buildAudit = ({ user, sessions = [], battles = [], ledger = {}, logs = [], answers = [] }) => {
  const totals = totalsOf(user);
  const sum = (list, get) => list.reduce((s, x) => s + (Number(get(x)) || 0), 0);
  const others = logs.filter(l => l.type === 'coins' && !isQuizLog(l) && !isBattleLog(l) && !isHomeworkLog(l));

  const sources = [
    { label: '測驗', amount: sum(sessions, s => s.coinsEarned), note: `${sessions.length} 場` },
    { label: '搶答對抗', amount: sum(battles, b => b.coins), note: `${battles.length} 場` },
    { label: '作業', amount: sum(Object.values(ledger), p => p?.a), note: `${Object.keys(ledger).length} 項` },
    { label: '其他加分（12/22 起）', amount: sum(others.filter(l => l.delta > 0), l => l.delta), note: '遊戲、老師加分、聊天室' },
    { label: '扣分（12/22 起）', amount: sum(others.filter(l => l.delta < 0), l => l.delta), note: '老師扣分' },
  ];
  const known = sum(sources, s => s.amount);

  const boughtAt = new Map(logs.filter(l => l.type === 'purchase' && l.item).map(l => [l.item, toDate(l.at)]));
  const purchases = purchasesOf(user).map(p => ({ ...p, at: boughtAt.get(p.id) || null }));

  // 作答紀錄依日期合併成「那天幾點到幾點有人用這個帳號作答」
  const days = new Map();
  answers.forEach((a) => {
    const at = toDate(a.timestamp);
    if (!at || Number.isNaN(at.getTime())) return;
    const day = days.get(localDay(at)) || { first: at, last: at, count: 0 };
    if (at < day.first) day.first = at;
    if (at > day.last) day.last = at;
    day.count += 1;
    days.set(localDay(at), day);
  });

  const timeline = [
    ...sessions.map(s => ({ kind: 'coins', at: toDate(s.timestamp), delta: s.coinsEarned || 0, text: `${s.subject || ''}${s.mode === 'formal' ? '正式測驗' : '練習'}，答對 ${s.finalScore ?? '?'}／${s.totalQuestions ?? '?'}` })),
    ...battles.map(b => ({ kind: 'coins', at: toDate(b.at), delta: b.coins || 0, text: `搶答對抗（第 ${b.rank ?? '?'} 名）` })),
    ...logs.filter(l => !(l.type === 'coins' && (isQuizLog(l) || isBattleLog(l))))
      .map(l => ({ kind: l.type, at: toDate(l.at), delta: l.delta || 0, text: l.reason || '' })),
    ...[...days.values()].map(d => ({ kind: 'use', at: d.last, from: d.first, delta: 0, text: `作答 ${d.count} 題` })),
  ].filter(e => e.at && !Number.isNaN(e.at.getTime())).sort((a, b) => b.at - a.at);

  return { ...totals, sources, known, diff: totals.earned - known, purchases, timeline };
};

// 晚上 10 點到早上 6 點
export const isLateNight = (d) => d.getHours() >= 22 || d.getHours() < 6;
