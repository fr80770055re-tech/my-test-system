// =========================================================================
// 🌟 搶答對抗：計分、分隊、排名、錯題統計（純函式，老師端與學生端共用）
// Firestore 結構：
//   battles/{gameId}                 房間狀態（所有人可讀，只有老師能寫）
//   battles/{gameId}/secret/deck     整副題目與正解（只有老師能讀寫）
//   battles/{gameId}/players/{uid}   玩家：名字、隊伍、分數、名次
//   battles/{gameId}/answers/{uid}_{題號}  學生作答（學生只能新增自己的）
// =========================================================================

export const BATTLE_ACTIVE_STATUSES = ['lobby', 'question', 'reveal', 'ended'];
export const ANSWER_GRACE_MS = 2000; // 網路延遲寬限：時間到後 2 秒內送達的答案仍算數
export const MIN_POINTS = 500;
export const MAX_POINTS = 1000;
export const TIME_LIMIT_CHOICES = [10, 20, 30, 60];
export const QUESTION_COUNT_CHOICES = [5, 10, 15, 20];

// 🌟 結算金幣：團體組勝隊 70、敗隊 40（平手雙方都算贏）；個人組每人 40；
// 前三名再各加 30／20／10（同分同名次；0 分不算進前三加碼）
export const BATTLE_REWARDS = { win: 70, lose: 40, solo: 40, top: [30, 20, 10] };

export const TEAM_LABELS = { red: '紅隊', blue: '藍隊' };
export const TEAM_COLORS = { red: '#b97a7a', blue: '#6e85b7' };

const ZHONG_CLASS_EMAIL_PREFIX = 'typs111'; // 與教師後台的五年忠班判斷相同
export const isZhongClassEmail = (email) => (email || '').toLowerCase().startsWith(ZHONG_CLASS_EMAIL_PREFIX);

// 🌟 這個帳號要不要被拉進對抗：依開房時老師選的群組，缺席生除外
export const isEligibleForBattle = (battle, uid, email) => {
  if (!battle || !uid) return false;
  if ((battle.excludedIds || []).includes(uid)) return false;
  if (battle.group === 'zhong') return isZhongClassEmail(email);
  if (battle.group === 'others') return !isZhongClassEmail(email);
  return true;
};

// 🌟 答對越快分數越高：一出題就答對拿 1000 分，最後一刻答對拿 500 分；答錯或沒答 0 分
export const calcPoints = (isCorrect, elapsedMs, timeLimitSec) => {
  if (!isCorrect) return 0;
  const limitMs = timeLimitSec * 1000;
  const ratio = Math.min(Math.max(elapsedMs / limitMs, 0), 1);
  return Math.round(MAX_POINTS - (MAX_POINTS - MIN_POINTS) * ratio);
};

// 🌟 隨機平分紅藍兩隊（人數最多差 1）
export const splitTeams = (ids, random = Math.random) => {
  const shuffled = [...ids];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const firstTeam = random() < 0.5 ? 'red' : 'blue';
  const secondTeam = firstTeam === 'red' ? 'blue' : 'red';
  const teams = {};
  shuffled.forEach((id, idx) => { teams[id] = idx % 2 === 0 ? firstTeam : secondTeam; });
  return teams;
};

// 🌟 遲到的人補進人少的那隊，一樣多就隨機
export const pickTeamForLatecomer = (players, random = Math.random) => {
  const red = players.filter(p => p.team === 'red').length;
  const blue = players.filter(p => p.team === 'blue').length;
  if (red !== blue) return red < blue ? 'red' : 'blue';
  return random() < 0.5 ? 'red' : 'blue';
};

// 🌟 依分數排名，同分同名次（例：1, 2, 2, 4）
export const rankPlayers = (players) => {
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0) || (a.name || '').localeCompare(b.name || ''));
  let lastScore = null;
  let lastRank = 0;
  return sorted.map((p, idx) => {
    const score = p.score || 0;
    if (score !== lastScore) { lastRank = idx + 1; lastScore = score; }
    return { ...p, score, rank: lastRank };
  });
};

// 🌟 隊伍分數用隊員平均，人數不同也公平
export const teamAverages = (players) => {
  const result = {};
  ['red', 'blue'].forEach((team) => {
    const members = players.filter(p => p.team === team);
    const total = members.reduce((sum, p) => sum + (p.score || 0), 0);
    result[team] = { count: members.length, avg: members.length ? Math.round(total / members.length) : 0 };
  });
  return result;
};

export const winningTeam = (averages) => {
  if (averages.red.avg === averages.blue.avg) return null;
  return averages.red.avg > averages.blue.avg ? 'red' : 'blue';
};

// 🌟 單題作答結果：每個玩家這題拿幾分（沒作答的人不會出現在 gains 裡）
// answers: [{ uid, choice, answeredAtMs }]
export const scoreQuestion = ({ answers, correct, startedAtMs, timeLimitSec }) => {
  const limitMs = timeLimitSec * 1000 + ANSWER_GRACE_MS;
  const gains = {};
  const optionCounts = { A: 0, B: 0, C: 0, D: 0 };
  let correctCount = 0;
  answers.forEach(({ uid, choice, answeredAtMs }) => {
    if (answeredAtMs == null || startedAtMs == null) return;
    const elapsed = answeredAtMs - startedAtMs;
    if (elapsed > limitMs) return; // 時間到才送達的答案不算
    if (optionCounts[choice] !== undefined) optionCounts[choice] += 1;
    const isCorrect = choice === correct;
    if (isCorrect) correctCount += 1;
    gains[uid] = { isCorrect, points: calcPoints(isCorrect, elapsed, timeLimitSec) };
  });
  return { gains, optionCounts, correctCount, answeredCount: Object.keys(gains).length };
};

// 🌟 錯題 Top N：沒答對的人（含答錯、沒作答）比例最高的題目，給老師帶全班檢討
// stats: [{ questionId, content, correctText, total, wrong }]
export const topWrongQuestions = (stats, n = 5) => stats
  .filter(s => s && s.total > 0 && s.wrong > 0)
  .map(s => ({ ...s, wrongRate: Math.round((s.wrong / s.total) * 100) }))
  .sort((a, b) => b.wrongRate - a.wrongRate || b.wrong - a.wrong)
  .slice(0, n);

// 🌟 依科目／單元從題庫挑題（單元 'ALL' 代表全部單元混合），題目不夠就全部用上
export const filterQuestionsForBattle = (questions, subject, unit) => questions.filter(q =>
  (q.subject || '未分類') === subject && (unit === 'ALL' || (q.unit || '未分類') === unit)
);

// 🌟 從學生資料取出目前穿戴的造型（新舊兩種欄位格式都支援），對抗畫面顯示頭像用
// fx：炫彩版的特效選擇（只留身上這兩件的），沒有就是空物件
export const avatarOf = (user) => {
  const base = user?.equipped?.base || user?.equippedBase || 'base_bear';
  const accessory = user?.equipped?.accessory || user?.equippedAccessory || null;
  const picked = user?.equipped?.fx || {};
  const fx = {};
  [base, accessory].forEach(id => { if (id && picked[id]) fx[id] = picked[id]; });
  return { base, accessory, fx };
};

// 🌟 紅藍戰況條：紅隊占整條的百分比（兩隊都 0 分時各半）
export const redShare = (teams) => {
  const red = teams?.red?.avg || 0;
  const blue = teams?.blue?.avg || 0;
  if (red + blue === 0) return 50;
  return Math.round((red / (red + blue)) * 100);
};

// 🌟 每位玩家這場拿多少金幣：ranked 是 rankPlayers 排好的名單，winner 是 'red'／'blue'／null（平手）
export const calcBattleRewards = ({ mode, ranked, winner }) => {
  const result = {};
  ranked.forEach((p) => {
    const base = mode === 'team'
      ? (!winner || p.team === winner ? BATTLE_REWARDS.win : BATTLE_REWARDS.lose)
      : BATTLE_REWARDS.solo;
    const bonus = (p.score || 0) > 0 && p.rank <= BATTLE_REWARDS.top.length ? BATTLE_REWARDS.top[p.rank - 1] : 0;
    result[p.id] = { base, bonus, total: base + bonus };
  });
  return result;
};
