import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CLASS_CHAT } from '../utils/chatModel';

// 🌟 自己看得到的聊天室（全班群組＋自己的私訊）；老師看得到全部
// 學生主頁也用它判斷聊天室按鈕要不要顯示「有新訊息」
export const useChatList = (uid, { enabled = true, isTeacher = false } = {}) => {
  const [classChat, setClassChat] = useState(null);
  const [dms, setDms] = useState([]);

  useEffect(() => {
    if (!enabled || !uid) return undefined;
    const onErr = (err) => console.warn('聊天列表讀取失敗', err);
    if (isTeacher) {
      return onSnapshot(collection(db, 'chats'), (snap) => {
        const all = snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
        setClassChat(all.find(c => c.id === CLASS_CHAT) || null);
        setDms(all.filter(c => c.id !== CLASS_CHAT));
      }, onErr);
    }
    const unsubClass = onSnapshot(doc(db, 'chats', CLASS_CHAT), (snap) => {
      setClassChat(snap.exists() ? { id: snap.id, ...snap.data({ serverTimestamps: 'estimate' }) } : null);
    }, onErr);
    const unsubDm = onSnapshot(query(collection(db, 'chats'), where('members', 'array-contains', uid)), (snap) => {
      setDms(snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
    }, onErr);
    return () => { unsubClass(); unsubDm(); };
  }, [uid, enabled, isTeacher]);

  return { classChat, dms };
};
