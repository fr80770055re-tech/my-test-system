import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { logInBatch } from './activityLog';

// 🌟 老師加扣分：一律以資料庫「當下」的餘額計算，不用畫面上的數字，才不會蓋掉學生剛賺到或剛花掉的金幣
// 全班一起加扣時放在同一個交易裡，要嘛全部成功、要嘛都不變；斷網時直接失敗，不會等連線後才拿舊數字寫入
const run = (targets, amount, reason) => runTransaction(db, async (tx) => {
  const refs = targets.map(st => doc(db, 'users', st.id));
  const snaps = await Promise.all(refs.map(ref => tx.get(ref)));
  snaps.forEach((snap, i) => {
    if (!snap.exists()) return; // 學生剛好第一次登入搬資料或被刪除
    const coins = snap.data().coins || 0;
    const next = Math.max(0, coins + amount); // 扣到 0 為止
    if (next === coins) return;
    tx.update(refs[i], { coins: next });
    logInBatch(tx, { uid: targets[i].id, email: snap.data().email, type: 'coins', delta: next - coins, reason });
  });
});

// 連續快按時一筆一筆照順序存，不會自己跟自己搶同一份資料
let queue = Promise.resolve();
export const adjustCoins = (targets, amount, reason) => {
  const job = queue.then(() => run(targets, amount, reason));
  queue = job.catch(() => {});
  return job;
};
