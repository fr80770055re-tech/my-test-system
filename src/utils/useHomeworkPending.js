import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { planHomeworkSettlement } from './homeworkRewards';

// 📒 有沒有「可以結算」的作業金幣（有人要發、或有人要扣回）
// 只在這台電腦登入過班級管理系統時才查得到；沒登入過就回傳 false（不顯示提示）
// 作業狀態和發放紀錄都即時追蹤：老師在班級管理系統改狀態、或結算完，提示會自己出現／消失
export default function useHomeworkPending(students, enabled) {
  const [homework, setHomework] = useState(null);
  const [ledgers, setLedgers] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    let unsubAuth = () => {};
    let unsubHw = () => {};
    import('./homeworkLink')
      .then(({ watchHomeworkUser, watchHomework }) => {
        if (!alive) return;
        unsubAuth = watchHomeworkUser((user) => {
          unsubHw();
          unsubHw = () => {};
          setHomework(null);
          if (user) unsubHw = watchHomework(user.uid, setHomework, () => setHomework(null));
        });
      })
      .catch(() => {});
    const unsubLedger = onSnapshot(
      collection(db, 'hw_ledger'),
      (snap) => setLedgers(Object.fromEntries(snap.docs.map(d => [d.id, d.data().paid || {}]))),
      () => setLedgers(null),
    );
    return () => { alive = false; unsubAuth(); unsubHw(); unsubLedger(); };
  }, [enabled]);

  return useMemo(() => {
    if (!enabled || !homework || !ledgers || !students.length) return false;
    return planHomeworkSettlement({ homework, students, ledgers, amount: 1 }).rows.length > 0;
  }, [enabled, homework, ledgers, students]);
}
