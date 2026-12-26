import { useEffect, useState } from 'react';
import { collection, doc, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CLASS_CHAT } from '../utils/chatModel';
import { subscribeLive, readDoc, readDocs } from '../utils/chatLive';

// 🌟 自己看得到的聊天室（全班群組＋自己的私訊）；老師看得到全部
// 學生主頁也用它判斷聊天室按鈕要不要顯示「有新訊息」
export const useChatList = (uid, { enabled = true, isTeacher = false } = {}) => {
  const [classChat, setClassChat] = useState(null);
  const [dms, setDms] = useState([]);

  useEffect(() => {
    if (!enabled || !uid) return undefined;
    const onErr = (err) => console.warn('聊天列表讀取失敗', err);
    if (isTeacher) {
      return subscribeLive(uid, 'chats', () => collection(db, 'chats'), readDocs, (all) => {
        setClassChat(all.find(c => c.id === CLASS_CHAT) || null);
        setDms(all.filter(c => c.id !== CLASS_CHAT));
      }, onErr);
    }
    const unsubClass = subscribeLive(uid, 'class', () => doc(db, 'chats', CLASS_CHAT), readDoc, setClassChat, onErr);
    const unsubDm = subscribeLive(uid, 'dms', () => query(collection(db, 'chats'), where('members', 'array-contains', uid)), readDocs, setDms, onErr);
    return () => { unsubClass(); unsubDm(); };
  }, [uid, enabled, isTeacher]);

  return { classChat, dms };
};
