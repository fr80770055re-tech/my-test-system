// =========================================================================
// 📒 作業金幣結算：比對「作業系統的繳交狀態」與「已發放紀錄」，算出這次要加／扣的金幣
// 規則（2026-12 與老師討論定案）：
// - 只有狀態「完成」(2) 才發；同一項作業每人只發一次
// - 同一項作業 = 作業名稱＋指派日期（沒有指派日期就只看名稱）
// - 已發過的作業還在清單上、但狀態不再是完成 → 扣回；作業從清單刪掉 → 保留
// - 扣到 0 為止（在寫入時處理，見 applyHomeworkSettlement）
// =========================================================================

export const HOMEWORK_DONE = 2;
export const DEFAULT_HOMEWORK_REWARD = 5;

export const taskKey = (name, date) => (date ? `${name}@${date}` : name);

// 發放紀錄用 email 當鑰匙：學生第一次登入時文件 id 會換成自己的 uid，email 不會變
export const ledgerIdOf = (student) => (student.email || '').trim().toLowerCase() || `id:${student.id}`;

// Realtime Database 會把「1、2、3…」當鍵的物件存成陣列，兩種都要能讀
const listOf = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter(x => typeof x === 'string' && x);

export const parseSeat = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : null;
};

/**
 * @param homework  作業系統資料 { tasks, taskDates, globalTaskData, studentCount }
 * @param students  要結算的學生 [{ id, name, email, seatNo, coins }]
 * @param ledgers   已發放紀錄 { [ledgerId]: { [taskKey]: { a: 金額, n: 作業名稱 } } }
 * @param amount    每項作業的金幣
 */
export function planHomeworkSettlement({ homework, students, ledgers, amount }) {
  const taskDates = homework?.taskDates || {};
  const status = homework?.globalTaskData || {};
  const seen = new Set();
  const tasks = listOf(homework?.tasks)
    .filter(name => !seen.has(name) && seen.add(name))
    .map(name => ({ name, key: taskKey(name, taskDates[name]) }));
  const count = parseInt(homework?.studentCount, 10) || 0;

  const noSeat = [];
  const bySeat = new Map();
  students.forEach((s) => {
    const seat = parseSeat(s.seatNo);
    if (!seat) { noSeat.push(s); return; }
    bySeat.set(seat, [...(bySeat.get(seat) || []), s]);
  });
  const duplicates = [...bySeat.entries()].filter(([, list]) => list.length > 1).map(([seat, list]) => ({ seat, students: list }));

  const rows = [];
  const outOfRange = [];
  bySeat.forEach((list, seat) => {
    if (list.length > 1) return; // 座號重複的先不發，請老師改好再結算
    const student = list[0];
    if (count && seat > count) { outOfRange.push({ seat, student }); return; }
    const own = status[seat] || {};
    const ledger = ledgers[ledgerIdOf(student)] || {};
    const pays = tasks.filter(t => own[t.name] === HOMEWORK_DONE && !ledger[t.key])
      .map(t => ({ key: t.key, name: t.name, amount }));
    const claws = tasks.filter(t => ledger[t.key] && own[t.name] !== HOMEWORK_DONE)
      .map(t => ({ key: t.key, name: t.name, amount: ledger[t.key].a || 0 }));
    if (pays.length || claws.length) rows.push({ student, seat, pays, claws });
  });
  rows.sort((a, b) => a.seat - b.seat);

  const matchedSeats = new Set([...bySeat.keys()]);
  const unmatchedSeats = [];
  for (let seat = 1; seat <= count; seat++) if (!matchedSeats.has(seat)) unmatchedSeats.push(seat);

  return { rows, tasks, noSeat, duplicates, outOfRange, unmatchedSeats, studentCount: count };
}

/**
 * 把一位學生這次的加／扣套到最新資料上（在交易裡呼叫，避免重複點擊或同時購物造成誤差）
 * 回傳 null 代表這位學生已經沒有要處理的項目
 */
export function settleOne({ row, coins, ledger, notice }) {
  const pays = row.pays.filter(p => !ledger[p.key]);
  const claws = row.claws.filter(c => ledger[c.key]).map(c => ({ ...c, amount: ledger[c.key].a || 0 }));
  if (!pays.length && !claws.length) return null;

  const gross = pays.reduce((s, p) => s + p.amount, 0) - claws.reduce((s, c) => s + c.amount, 0);
  const newCoins = Math.max(0, (coins || 0) + gross); // 扣到 0 為止，不夠扣的就算了
  const delta = newCoins - (coins || 0);

  const nextLedger = { ...ledger };
  pays.forEach(p => { nextLedger[p.key] = { a: p.amount, n: p.name }; });
  claws.forEach(c => { delete nextLedger[c.key]; });

  // 學生還沒看過上一次的提示，就接在後面一起顯示
  const items = [
    ...(notice?.items || []),
    ...pays.map(p => ({ n: p.name, d: p.amount })),
    ...claws.map(c => ({ n: c.name, d: -c.amount })),
  ].slice(-40);

  const reason = [...pays.map(p => p.name), ...claws.map(c => `收回${c.name}`)].join('、');
  return { newCoins, delta, nextLedger, reason, notice: { items, total: (notice?.total || 0) + delta } };
}
