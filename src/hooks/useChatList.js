import { useEffect, useMemo, useState } from 'react';
import { collection, doc, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CLASS_CHAT, millis } from '../utils/chatModel';
import { subscribeLive, readDoc, readDocs } from '../utils/chatLive';

// 🌟 自己看得到的聊天室（全班群組＋自己的私訊）；老師看得到全部
// 學生主頁也用它判斷聊天室按鈕要不要顯示「有新訊息」
export const useChatList = (uid, { enabled = true, isTeacher = false } = {}) => {
  const [classChat, setClassChat] = useState(null);
  const [dms, setDms] = useState([]);
  const [classRead, setClassRead] = useState(null); // 自己在全班群組讀到的時間

  useEffect(() => {
    if (!enabled || !uid) return undefined;
    const onErr = (err) => console.warn('聊天列表讀取失敗', err);
    const unsubRead = subscribeLive(uid, 'classRead', () => doc(db, 'chats', CLASS_CHAT, 'reads', uid), readDoc, r => setClassRead(r?.at || null), onErr);
    if (isTeacher) {
      const unsubAll = subscribeLive(uid, 'chats', () => collection(db, 'chats'), readDocs, (all) => {
        setClassChat(all.find(c => c.id === CLASS_CHAT) || null);
        setDms(all.filter(c => c.id !== CLASS_CHAT));
      }, onErr);
      return () => { unsubRead(); unsubAll(); };
    }
    const unsubClass = subscribeLive(uid, 'class', () => doc(db, 'chats', CLASS_CHAT), readDoc, setClassChat, onErr);
    const unsubDm = subscribeLive(uid, 'dms', () => query(collection(db, 'chats'), where('members', 'array-contains', uid)), readDocs, setDms, onErr);
    return () => { unsubRead(); unsubClass(); unsubDm(); };
  }, [uid, enabled, isTeacher]);

  // 舊版把群組已讀寫在 chats/class.read，取比較新的那個，更新後不會全班突然跳「新」
  const merged = useMemo(() => {
    if (!classChat || millis(classRead) <= millis(classChat.read?.[uid])) return classChat;
    return { ...classChat, read: { ...classChat.read, [uid]: classRead } };
  }, [classChat, classRead, uid]);

  return { classChat: merged, dms };
};
