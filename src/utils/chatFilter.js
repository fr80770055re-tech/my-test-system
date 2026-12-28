// 🌟 聊天室：粗俗字眼換成 ***、洗版偵測（純函式，方便測試）
// 粗話清單也有一份精簡版寫在 firestore.rules（擋住繞過畫面直接送出的原文），兩邊要一起改

// 常見粗話與諧音、錯字寫法（字跟字中間夾空白或符號也抓得到，例如「靠 北」「f.u.c.k」）
const BAD_WORDS = [
  '幹你娘', '幹妳娘', '幹你', '幹妳', '幹林', '幹拎', '幹恁', '干你娘', '干你', '淦', '姦',
  '靠北', '靠杯', '靠夭', '靠腰', '哭北', '哭夭', '靠ㄅ',
  '雞掰', '機掰', '雞巴', '機巴', '雞八', '機八', '基掰', '雞歪', '機歪',
  '操你', '操妳', '肏', '屌', '草泥馬', '草你', '尼瑪', '你妹的',
  '他媽的', '他馬的', '你媽的', '你媽死', '你娘', '妳娘', '恁娘', '恁老師', '恁爸', '林北', '林祖嬤', '賽恁',
  '王八蛋', '王八', '混蛋', '賤人', '賤貨', '犯賤', '婊子', '婊', '妓女', '去死', '下地獄',
  '智障', '白痴', '白癡', '北七', '低能', '腦殘', '廢物', '三小', '衝三小', '洨', '屁眼', '卵葩', '懶趴', '懶叫',
  'ㄍㄋㄋ', 'ㄍㄢˋ', 'ㄎㄅ', 'ㄐㄅ', 'ㄈㄑ',
  'fuck', 'fuk', 'fck', 'f*ck', 'shit', 'bitch', 'asshole', 'dick', 'wtf', 'stfu', 'damn',
];

const SEP = '[\\s.\\-_~,，。、!！?？*＊…·]*';
const escape = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BAD_RE = new RegExp(
  BAD_WORDS
    .sort((a, b) => b.length - a.length)
    .map(w => [...w].map(escape).join(SEP))
    .join('|'),
  'gi',
);

// 「幹」單獨出現時大多是粗話，但「幹嘛、幹部、能幹、樹幹」是正常用字，這些放行
const GAN_OK_AFTER = '嘛麼部啥什活勁線道細事練員架';
const GAN_OK_BEFORE = '能樹骨主才精苦實軀枝根蠻驅莖';

const stars = (s) => '*'.repeat(Math.min(Math.max([...s].length, 2), 6));

export const maskProfanity = (text) => {
  if (!text) return text;
  let out = text.replace(BAD_RE, stars);
  out = [...out].map((ch, i, arr) => {
    if (ch !== '幹') return ch;
    const next = arr[i + 1];
    const prev = arr[i - 1];
    if ((next && GAN_OK_AFTER.includes(next)) || (prev && GAN_OK_BEFORE.includes(prev))) return ch;
    return '*';
  }).join('');
  return out;
};

export const hasProfanity = (text) => maskProfanity(text) !== text;

// 🌟 洗版：10 秒內送超過 5 則、或同一句話連續送 3 次 → 暫停發言 1 分鐘；10 分鐘內再犯 → 暫停 5 分鐘
export const SPAM_WINDOW_MS = 10000;
export const SPAM_MAX_IN_WINDOW = 5;
export const SPAM_SAME_TEXT = 3;
export const MIN_GAP_MS = 1000;      // 兩則之間至少隔 1 秒
export const MAX_LENGTH = 200;
export const MAX_LENGTH_LINK = 500;  // 有網址時放寬（中文網址會變得很長），與 firestore.rules 同步
export const MAX_REPEAT_CHAR = 15;   // 同一個字連續超過 15 次（例如「哈哈哈…」一整排）不送出

export const pauseLength = (lastPausedAt, now) => (lastPausedAt && now - lastPausedAt < 10 * 60000 ? 5 * 60000 : 60000);

// recent：自己最近送出的 [{ text, at }]（舊→新）
// 回傳 { ok: true } 或 { ok: false, pause: true（要暫停發言）, reason }
export const checkSend = (recent, text, now) => {
  const clean = text.trim();
  if (!clean) return { ok: false, reason: '還沒有打字喔' };
  const max = /https?:\/\/|www\./i.test(clean) ? MAX_LENGTH_LINK : MAX_LENGTH;
  if ([...clean].length > max) return { ok: false, reason: `一則最多 ${max} 個字` };
  if (new RegExp(`(.)\\1{${MAX_REPEAT_CHAR},}`, 'u').test(clean)) return { ok: false, reason: '同一個字不要一直重複喔' };
  const last = recent[recent.length - 1];
  if (last && now - last.at < MIN_GAP_MS) return { ok: false, reason: '慢一點，等一下再送' };
  const inWindow = recent.filter(r => now - r.at < SPAM_WINDOW_MS).length;
  if (inWindow + 1 > SPAM_MAX_IN_WINDOW) return { ok: false, pause: true, reason: '訊息送太快了' };
  const tail = recent.slice(-(SPAM_SAME_TEXT - 1));
  if (tail.length === SPAM_SAME_TEXT - 1 && tail.every(r => r.text === clean && now - r.at < 60000)) {
    return { ok: false, pause: true, reason: '同一句話一直重複' };
  }
  return { ok: true };
};
