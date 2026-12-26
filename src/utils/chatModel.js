// 🌟 聊天室資料結構（Firestore）
// chat_members/{uid}：{ name, avatar }  聊天室裡顯示的名字與造型（學生進聊天室時自己更新）
// chats/class：全班群組；chats/dm_{較小uid}_{較大uid}：一對一私訊
//   { type, members（私訊才有）, lastText, lastName, lastUid, lastAt, read: { uid: 讀到的時間 } }
// chats/{id}/messages/{id}：{ uid, name, text, at, deleted（老師刪除） }
// chat_mutes/{uid}：{ until } 老師暫停某位學生發言到什麼時候
import { isZhongClassEmail } from './battle';

export const TEACHER_EMAIL = 'fr80770055re@gmail.com';
export const CLASS_CHAT = 'class';
export const MESSAGE_PAGE = 40; // 每個聊天室先載入最新 40 則，按「看更早的訊息」再多載 40 則

// 已讀先等一下再寫，等待期間的新訊息合併成一次：全班共用同一份文件，每則都馬上寫會塞車
// 群組等 10～20 秒（每個人錯開）；私訊只有兩個人，很快就寫
export const readDelay = (isDm) => (isDm ? 500 : 10000 + Math.random() * 10000);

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
