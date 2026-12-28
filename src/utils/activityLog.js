import { addDoc, collection, doc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

// 🌟 後台「異動紀錄」：登入、金幣加扣、購買，一筆一個文件存在 activity_logs
// { uid, email, type: 'login' | 'coins' | 'purchase', delta 金幣變動, reason 來源說明, item 買的東西 id, at 時間 }
// 保留一年（學生反映金幣有問題時才查得到），更舊的會在老師打開紀錄頁時自動清掉

export const LOG_DAYS = 365;
export const LOG_TYPES = {
  login: '登入',
  coins: '金幣',
  purchase: '購買',
};

const entryOf = ({ uid, email, type, delta = 0, reason = '', item = null }) => ({
  uid,
  email: email || '',
  type,
  delta: Number(delta) || 0,
  reason: String(reason).slice(0, 60),
  ...(item ? { item } : {}),
  at: serverTimestamp(),
});

// 學生端：存檔成功後再記一筆；記錄失敗不影響遊戲，只在 console 提醒
export const logActivity = (entry) => addDoc(collection(db, 'activity_logs'), entryOf(entry))
  .catch(err => console.warn('異動紀錄寫入失敗', err));

// 老師端的批次寫入（writeBatch／transaction）：跟金幣一起寫，要嘛都成功、要嘛都不寫
export const logInBatch = (batchOrTx, entry) => {
  batchOrTx.set(doc(collection(db, 'activity_logs')), entryOf(entry));
};

// 每個分頁登入後只記一次「登入」（重新整理不重複記）
export const logLoginOnce = (user) => {
  if (!user?.uid) return;
  const key = `logged-login-${user.uid}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    // 無痕模式等不能用 sessionStorage 的情況：照記
  }
  logActivity({ uid: user.uid, email: user.email, type: 'login', reason: '登入' });
};
