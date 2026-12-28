// 🌟 聊天室資料結構（Firestore）
// chat_members/{uid}：{ name, avatar }  聊天室裡顯示的名字與造型（學生進聊天室時自己更新）
// chats/class：全班群組；chats/dm_{較小uid}_{較大uid}：一對一私訊
//   { type, members（私訊才有）, lastText, lastName, lastUid, lastAt, read: { uid: 讀到的時間 }（只有私訊用） }
// chats/class/reads/{uid}：{ at } 全班群組的已讀，一人一份。不能寫在 chats/class 上：
//   全班同時搶寫同一份文件會讓送訊息變慢，而且每次已讀都會再推給全班一次
// chats/{id}/messages/{id}：{ uid, name, text, at, deleted（老師刪除）, qid（今日一問的回答，哪一天的）, reactions: { uid: 表情 },
//   sticker（貼圖 id，見 src/data/stickers.js）, reward（老師送的小幫手金幣，一則只能送一次） }
// chat_board/notice：{ text, at } 老師公告，置頂在全班群組最上面
// chat_board/links：{ hosts } 老師另外開放、學生貼了可以點的網站（見 src/utils/chatLinks.js）
// chat_daily/{YYYY-MM-DD}：{ question, endsAt } 老師出的今日一問
// chat_daily/{YYYY-MM-DD}/answers/{uid}：{ uid, at } 誰回答過了（每人每天只能有一份，金幣只領一次）
// chat_mutes/{uid}：{ until } 老師暫停某位學生發言到什麼時候
import { isZhongClassEmail } from './battle';

export const TEACHER_EMAIL = 'fr80770055re@gmail.com';
export const CLASS_CHAT = 'class';
export const MESSAGE_PAGE = 40; // 每個聊天室先載入最新 40 則，按「看更早的訊息」再多載 40 則

// 已讀先等一下再寫，等待期間的新訊息合併成一次
export const readDelay = (isDm) => (isDm ? 500 : 2000);

export const canChat = (email) => isZhongClassEmail(email) || email === TEACHER_EMAIL;
export const dmIdOf = (a, b) => (a < b ? `dm_${a}_${b}` : `dm_${b}_${a}`);
export const dmPartner = (chatId, me) => chatId.split('_').slice(1).find(id => id !== me);

export const toDate = (ts) => (ts?.toDate ? ts.toDate() : ts instanceof Date ? ts : null);
export const millis = (ts) => toDate(ts)?.getTime() || 0;

// 有別人傳的新訊息，而且自己還沒讀到
export const isUnread = (chat, me) => Boolean(chat?.lastAt && chat.lastUid !== me && millis(chat.lastAt) > millis(chat.read?.[me]));

const WEEK = '日一二三四五六';
const pad = (n) => String(n).padStart(2, '0');
export const fmtClock = (d) => (d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '');
export const fmtDay = (d) => `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
export const sameDay = (a, b) => a && b && a.toDateString() === b.toDateString();

// 聊天列表的時間：今天顯示幾點幾分，昨天顯示「昨天」，更早顯示日期
export const fmtListTime = (d, now = new Date()) => {
  if (!d) return '';
  if (sameDay(d, now)) return fmtClock(d);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return '昨天';
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

// 現在時間（事件處理裡呼叫）
export const nowTime = () => Date.now();

// 🌟 今日一問：第一次回答得金幣
export const DAILY_REWARD = 5;
export const DAILY_MIN_LENGTH = 5; // 回答至少幾個字（不算空白和標點）
export const DAILY_MAX_QUESTION = 100;
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const endOfDay = () => { const d = new Date(); d.setHours(23, 59, 59, 0); return d; };

// 回答夠不夠認真：回傳要顯示的提醒，沒問題就回傳空字串
export const checkAnswer = (text, masked) => {
  if (masked !== text) return '請用好聽的話回答喔';
  const chars = [...text.replace(/[^\p{L}\p{N}]/gu, '')];
  if (chars.length < DAILY_MIN_LENGTH) return `回答至少要 ${DAILY_MIN_LENGTH} 個字喔`;
  if (new Set(chars).size < 3) return '認真寫一句話回答吧';
  return '';
};

// 🌟 老師公告、小幫手獎勵
export const NOTICE_MAX = 500;
export const HELPER_REWARDS = [3, 5, 10];

// 🌟 表情回應：只有正面的，每人每則訊息一個（清單與 firestore.rules 同步）
export const REACTIONS = [
  { id: 'like', icon: '👍', label: '讚' },
  { id: 'cheer', icon: '💪', label: '加油' },
  { id: 'congrats', icon: '🎉', label: '恭喜' },
  { id: 'learned', icon: '💡', label: '學到了' },
  { id: 'same', icon: '🙋', label: '我也是' },
];
