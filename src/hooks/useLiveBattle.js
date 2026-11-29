import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { BATTLE_ACTIVE_STATUSES } from '../utils/battle';

// 🌟 監看老師是否開了搶答對抗房間：有的話回傳最新那一場 { id, ...房間資料 }，沒有就是 null
export function useLiveBattle(enabled) {
  const [battle, setBattle] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const q = query(collection(db, 'battles'), where('status', 'in', BATTLE_ACTIVE_STATUSES));
    return onSnapshot(q, (snap) => {
      const games = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setBattle(games[0] || null);
    }, (error) => {
      // 規則還沒更新或網路斷線時，不影響學生原本的使用
      console.error('讀取搶答對抗失敗', error);
      setBattle(null);
    });
  }, [enabled]);

  // 登出或換成老師帳號時，不再沿用上一個帳號看到的房間
  return enabled ? battle : null;
}
