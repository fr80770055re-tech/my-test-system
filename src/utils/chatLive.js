import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../firebase';

// 🌟 聊天室共用的即時監聽：離開畫面後先保留幾分鐘，回來時直接顯示手上的資料，不用重新下載
// 只給聊天室用；測驗、商城、搶答的監聽不經過這裡
const KEEP_MS = 5 * 60000;
const entries = new Map(); // `${uid}|${name}` → { subs, value, has, unsub, timer }

const close = (key, entry) => {
  clearTimeout(entry.timer);
  entry.unsub?.();
  if (entries.get(key) === entry) entries.delete(key);
};

// 共用平板換人登入：上一個帳號的資料全部丟掉
onAuthStateChanged(auth, (user) => {
  [...entries].forEach(([key, entry]) => {
    if (!user || !key.startsWith(`${user.uid}|`)) close(key, entry);
  });
});

// makeRef：要監聽的文件或查詢；read：把 snapshot 轉成畫面要的資料
export const subscribeLive = (uid, name, makeRef, read, onData, onError = () => {}) => {
  const key = `${uid}|${name}`;
  let entry = entries.get(key);
  if (!entry) {
    const created = { subs: new Set(), value: undefined, has: false, unsub: null, timer: null };
    entries.set(key, created);
    created.unsub = onSnapshot(makeRef(), (snap) => {
      created.value = read(snap);
      created.has = true;
      created.subs.forEach(s => s.onData(created.value));
    }, (err) => {
      // 出錯的監聽已經停了，拿掉它，下次進來才會重新連線
      close(key, created);
      created.subs.forEach(s => s.onError(err));
    });
    entry = created;
  }
  clearTimeout(entry.timer);
  const sub = { onData, onError };
  entry.subs.add(sub);
  if (entry.has) onData(entry.value);
  return () => {
    entry.subs.delete(sub);
    if (entry.subs.size === 0 && entries.get(key) === entry) {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => close(key, entry), KEEP_MS);
    }
  };
};

const withId = (d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) });
export const readDoc = (snap) => (snap.exists() ? withId(snap) : null);
export const readDocs = (snap) => snap.docs.map(withId);

// 某個聊天室最新的 count 則訊息（舊→新）
export const subscribeMessages = (uid, chatId, count, onData, onError) => subscribeLive(
  uid,
  `messages/${chatId}/${count}`,
  () => query(collection(db, 'chats', chatId, 'messages'), orderBy('at', 'desc'), limit(count)),
  (snap) => readDocs(snap).reverse(),
  onData,
  onError,
);
