import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch, Timestamp, deleteDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import TitleText from './TitleText';
import PixelIcon from './PixelIcon';
import PixelDialog from './PixelDialog';
import { BattleAvatar } from './BattleVisuals';
import { avatarOf } from '../utils/battle';
import { useChatList } from '../hooks/useChatList';
import { maskProfanity, checkSend, pauseLength, MAX_LENGTH } from '../utils/chatFilter';
import {
  CLASS_CHAT, MESSAGE_PAGE, readDelay, nowTime, dmIdOf, dmPartner, toDate, millis, isUnread, fmtClock, fmtDay, sameDay, fmtListTime,
} from '../utils/chatModel';
import { subscribeLive, subscribeMessages } from '../utils/chatLive';

// =========================================================================
// 🌟 聊天室（LINE 的邏輯）：聊天列表 → 點進去聊天；全班群組＋一對一私訊
// 粗話自動變成 ***；洗版會被暫停發言；老師可以刪訊息、暫停某位學生發言
// =========================================================================

// 洗版暫停記在這台裝置上，但每個帳號分開記（共用平板換人登入不會被前一個人連累）
const pauseKey = (uid) => `chat-pause-${uid}`;
const readPause = (uid) => {
  try { return JSON.parse(localStorage.getItem(pauseKey(uid))) || {}; } catch { return {}; }
};

// 頭像：學生用自己的造型；老師用老師圖示
const Avatar = ({ member, size = 40 }) => (
  member?.teacher
    ? <div style={{ ...styles.teacherAvatar, width: size, height: size, fontSize: size * 0.6 }}><PixelIcon e="👩‍🏫" /></div>
    : <div style={{ ...styles.avatarBox, width: size, height: size }}><BattleAvatar avatar={member?.avatar} size={size} /></div>
);

// 名字和造型都沒變，就不用再寫一次（每寫一次，聊天室裡每個人都要重新下載）
const sameProfile = (saved, name, avatar) => Boolean(saved) && saved.name === name
  && (saved.avatar?.base ?? null) === (avatar?.base ?? null)
  && (saved.avatar?.accessory ?? null) === (avatar?.accessory ?? null)
  && [avatar?.base, avatar?.accessory].every(id => !id || (saved.avatar?.fx?.[id] ?? null) === (avatar?.fx?.[id] ?? null));

const readMembers = (snap) => Object.fromEntries(snap.docs.map(d => [d.id, d.data()]));

const ChatRoom = ({ user, userData, isTeacher = false, onBack }) => {
  const me = user.uid;
  const [members, setMembers] = useState({});
  const [membersReady, setMembersReady] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [picking, setPicking] = useState(false);
  const { classChat, dms } = useChatList(me, { isTeacher });

  // 進聊天室時更新自己的名字與造型，別人才看得到
  // 跟 firestore.rules 的檢查一致：有 name 用 name，沒有才用 displayName
  const myName = isTeacher ? '老師' : (userData?.name ?? userData?.displayName ?? '同學');
  // 用造型的內容（字串）當依據：只有真的換造型才重寫，不會因為金幣變動等其他欄位一直寫
  const myAvatarKey = isTeacher ? '' : JSON.stringify(avatarOf(userData));
  const saved = members[me];
  useEffect(() => {
    if (!membersReady) return;
    const avatar = isTeacher ? null : JSON.parse(myAvatarKey);
    if (sameProfile(saved, myName, avatar) && Boolean(saved.teacher) === isTeacher) return;
    const data = { name: myName, avatar, ...(isTeacher ? { teacher: true } : {}), updatedAt: serverTimestamp() };
    setDoc(doc(db, 'chat_members', me), data).catch(err => console.warn('聊天室成員資料更新失敗', err));
  }, [me, isTeacher, myName, myAvatarKey, membersReady, saved]);

  useEffect(() => subscribeLive(me, 'members', () => collection(db, 'chat_members'), readMembers, (data) => {
    setMembers(data);
    setMembersReady(true);
  }, (err) => {
    console.warn('聊天室成員讀取失敗', err);
    setMembersReady(true);
  }), [me]);

  // 還在聊天列表時就先抓全班群組的訊息，點進去馬上看得到
  useEffect(() => subscribeMessages(me, CLASS_CHAT, MESSAGE_PAGE, () => {}), [me]);

  const chatTitle = (chatId) => {
    if (chatId === CLASS_CHAT) return '五年忠班';
    const ids = chatId.split('_').slice(1);
    if (ids.includes(me)) return members[dmPartner(chatId, me)]?.name || '同學';
    return ids.map(id => members[id]?.name || '?').join(' ↔ '); // 老師看學生之間的私訊
  };

  const list = useMemo(() => {
    const rows = [classChat || { id: CLASS_CHAT }, ...dms];
    return rows.sort((a, b) => (a.id === CLASS_CHAT ? -1 : b.id === CLASS_CHAT ? 1 : millis(b.lastAt) - millis(a.lastAt)));
  }, [classChat, dms]);

  if (openId) {
    const chat = openId === CLASS_CHAT ? classChat : dms.find(c => c.id === openId);
    return (
      <ChatThread
        key={openId}
        chatId={openId}
        chat={chat}
        title={chatTitle(openId)}
        me={me}
        myName={myName}
        members={members}
        isTeacher={isTeacher}
        onBack={() => setOpenId(null)}
      />
    );
  }

  if (picking) {
    const people = Object.entries(members)
      .filter(([id]) => id !== me)
      .sort((a, b) => (a[1].teacher ? -1 : b[1].teacher ? 1 : (a[1].name || '').localeCompare(b[1].name || '', 'zh-Hant')));
    return (
      <div className="pixel-card view-enter" style={styles.shell}>
        <div style={styles.topBar}>
          <button className="pixel-btn btn-gray" style={styles.backBtn} onClick={() => setPicking(false)} aria-label="返回聊天列表"><PixelIcon e="⬅" /></button>
          <span style={styles.topTitle}>傳私訊給…</span>
        </div>
        <div style={styles.scrollArea}>
          {people.length === 0 && <p style={styles.empty}>還沒有其他同學進過聊天室。</p>}
          {people.map(([id, m]) => (
            <button key={id} style={styles.listRow} onClick={() => { setPicking(false); setOpenId(dmIdOf(me, id)); }}>
              <Avatar member={m} size={44} />
              <span style={styles.rowName}>{m.name}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pixel-card view-enter" style={styles.shell}>
      <div style={styles.topBar}>
        {onBack && <button className="pixel-btn btn-gray" style={styles.backBtn} onClick={onBack} aria-label="回首頁"><PixelIcon e="⬅" /></button>}
        <span style={styles.topTitle}><TitleText text="聊天室" /></span>
        <button className="pixel-btn btn-blue" style={styles.newBtn} onClick={() => setPicking(true)}>＋ 私訊</button>
      </div>
      <div style={styles.scrollArea}>
        {list.map(c => {
          const partner = c.id === CLASS_CHAT ? null : members[dmPartner(c.id, me) || c.id.split('_')[1]];
          const unread = isUnread(c, me);
          return (
            <button key={c.id} style={styles.listRow} onClick={() => setOpenId(c.id)}>
              {c.id === CLASS_CHAT
                ? <div style={styles.groupIcon}><PixelIcon e="👥" /></div>
                : <Avatar member={partner} size={44} />}
              <span style={styles.rowMain}>
                <span style={styles.rowName}>{chatTitle(c.id)}</span>
                <span style={styles.rowLast}>
                  {c.lastText ? `${c.id === CLASS_CHAT && c.lastName ? `${c.lastName}：` : ''}${maskProfanity(c.lastText)}` : '還沒有訊息，來打聲招呼吧！'}
                </span>
              </span>
              <span style={styles.rowSide}>
                <span style={styles.rowTime}>{fmtListTime(toDate(c.lastAt))}</span>
                {unread && <span style={styles.unreadDot} aria-label="有新訊息">新</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p style={styles.footNote}>聊天室的訊息老師都看得到，請用好聽的話聊天喔！</p>
    </div>
  );
};

// -------------------------------------------------------------------------
// 一個聊天室裡面：訊息泡泡、已讀、輸入框
// -------------------------------------------------------------------------
// 一則訊息：內容沒變就不重畫（打字、倒數、別人已讀時，其他訊息都不用動）
const MessageRow = memo(({ msg, member, mine, isDm, isTeacher, newDay, sameSender, reads, onDelete }) => {
  const d = toDate(msg.at);
  return (
    <div>
      {newDay && d && <div style={styles.daySep}><span style={styles.dayChip}>{fmtDay(d)}</span></div>}
      <div style={{ ...styles.msgRow, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: sameSender ? 4 : 12 }}>
        {!mine && (sameSender ? <div style={{ width: 40, flexShrink: 0 }} /> : <Avatar member={member} size={40} />)}
        <div style={{ maxWidth: '72%', display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start' }}>
          {!mine && !sameSender && !isDm && <span style={styles.sender}>{member?.name || msg.name}</span>}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, flexDirection: mine ? 'row-reverse' : 'row' }}>
            <div style={{ ...styles.bubble, ...(mine ? styles.bubbleMine : styles.bubbleOther), ...(msg.deleted ? styles.bubbleDeleted : {}) }}>
              {msg.deleted ? '這則訊息已被老師刪除' : maskProfanity(msg.text)}
            </div>
            <div style={{ ...styles.meta, textAlign: mine ? 'right' : 'left' }}>
              {mine && reads > 0 && <div>{isDm ? '已讀' : `已讀 ${reads}`}</div>}
              <div>{msg.at ? fmtClock(d) : '傳送中'}</div>
              {isTeacher && !msg.deleted && (
                <button style={styles.delBtn} onClick={() => onDelete(msg)} aria-label="刪除這則訊息"><PixelIcon e="🗑" /></button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
MessageRow.displayName = 'MessageRow';

const ChatThread = ({ chatId, chat, title, me, myName, members, isTeacher, onBack }) => {
  const [messages, setMessages] = useState(null);
  const [count, setCount] = useState(MESSAGE_PAGE);
  const [text, setText] = useState('');
  const [hint, setHint] = useState('');
  const [sending, setSending] = useState(false);
  const [mute, setMute] = useState(null);       // 老師設定的暫停發言
  const [pause, setPause] = useState(() => readPause(me)); // 洗版自動暫停 { until, at }
  const [now, setNow] = useState(() => Date.now());
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [showMembers, setShowMembers] = useState(false);
  const recent = useRef([]);
  const scrollRef = useRef(null);
  const nearBottom = useRef(true);
  const lastIdRef = useRef(null);
  const olderAnchor = useRef(null);  // 按「看更早的訊息」當下的捲動位置
  const markedRef = useRef(0);
  const readTimer = useRef(null);
  const isDm = chatId !== CLASS_CHAT;
  const amMember = !isDm || chatId.split('_').includes(me);

  useEffect(() => subscribeMessages(me, chatId, count, setMessages, (err) => {
    console.warn('訊息讀取失敗', err);
    setMessages(prev => prev || []);
  }), [me, chatId, count]);

  useEffect(() => {
    if (isTeacher) return undefined;
    return onSnapshot(doc(db, 'chat_mutes', me), (snap) => setMute(snap.exists() ? snap.data() : null), () => {});
  }, [me, isTeacher]);

  // 有新訊息就捲到最下面（正在往上看舊訊息時不打斷）；載入更早的訊息時停在原本看的地方
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box || !messages?.length) return;
    const last = messages[messages.length - 1];
    const anchor = olderAnchor.current;
    if (last.id !== lastIdRef.current) {
      const first = lastIdRef.current === null;
      lastIdRef.current = last.id;
      if (first || nearBottom.current || last.uid === me) {
        olderAnchor.current = null;
        box.scrollTop = box.scrollHeight;
        return;
      }
    }
    if (anchor && messages.length > anchor.length) {
      olderAnchor.current = null;
      box.scrollTop = anchor.top + (box.scrollHeight - anchor.height);
    }
  }, [messages, me]);

  const loadOlder = () => {
    const box = scrollRef.current;
    olderAnchor.current = { top: box.scrollTop, height: box.scrollHeight, length: messages.length };
    nearBottom.current = false;
    setCount(c => c + MESSAGE_PAGE);
  };

  // 已讀：看到別人的新訊息，就把自己讀到的時間記在聊天室文件上（合併寫入，見 readDelay）
  const flushRead = useCallback(() => {
    if (!readTimer.current) return;
    clearTimeout(readTimer.current);
    readTimer.current = null;
    updateDoc(doc(db, 'chats', chatId), { [`read.${me}`]: serverTimestamp() }).catch(err => console.warn('已讀更新失敗', err));
  }, [chatId, me]);

  useEffect(() => {
    if (!chat || !(amMember || isTeacher) || !messages?.length) return;
    const latest = [...messages].reverse().find(m => m.uid !== me);
    const at = millis(latest?.at);
    if (!at || at <= millis(chat.read?.[me]) || at <= markedRef.current) return;
    markedRef.current = at;
    if (!readTimer.current) readTimer.current = setTimeout(flushRead, readDelay(isDm));
  }, [messages, chat, me, amMember, isTeacher, isDm, flushRead]);

  // 離開聊天室或切到別的 App 時，還沒寫的已讀馬上寫
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushRead(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); flushRead(); };
  }, [flushRead]);

  const muteUntil = millis(mute?.until);
  const pausedUntil = Math.max(muteUntil, pause.until || 0);
  // 只有被暫停發言時才需要每秒倒數
  useEffect(() => {
    if (!pausedUntil) return undefined;
    let timer = null;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t < pausedUntil) timer = setTimeout(tick, 1000);
    };
    timer = setTimeout(tick, 0);
    return () => clearTimeout(timer);
  }, [pausedUntil]);
  const blocked = !isTeacher && pausedUntil > now;
  const remain = Math.ceil((pausedUntil - now) / 1000);

  const send = async () => {
    if (sending || blocked || !amMember) return;
    const clean = text.trim();
    const t = nowTime();
    if (!isTeacher) {
      const verdict = checkSend(recent.current, clean, t);
      if (!verdict.ok) {
        if (verdict.pause) {
          const next = { until: t + pauseLength(pause.at, t), at: t };
          setPause(next);
          try { localStorage.setItem(pauseKey(me), JSON.stringify(next)); } catch { /* 不能存就算了 */ }
          setHint(`${verdict.reason}，先休息一下再聊`);
        } else {
          setHint(verdict.reason);
        }
        return;
      }
    } else if (!clean) {
      return;
    }
    const masked = maskProfanity(clean);
    setSending(true);
    setHint(masked !== clean ? '有不好聽的字，已經幫你變成 ***' : '');
    try {
      const batch = writeBatch(db);
      batch.set(doc(collection(db, 'chats', chatId, 'messages')), { uid: me, name: myName, text: masked, at: serverTimestamp() });
      batch.set(doc(db, 'chats', chatId), {
        type: isDm ? 'dm' : 'class',
        ...(isDm ? { members: chatId.split('_').slice(1) } : {}),
        lastText: masked.slice(0, 60),
        lastName: myName,
        lastUid: me,
        lastAt: serverTimestamp(),
      }, { merge: true });
      await batch.commit();
      recent.current = [...recent.current, { text: clean, at: t }].slice(-10);
      setText('');
    } catch (err) {
      console.error('訊息送出失敗', err);
      setHint(err?.code === 'permission-denied' ? '現在不能發言，可能被老師暫停了' : '沒有送出去，請再試一次');
    }
    setSending(false);
  };

  const deleteMessage = async (msg) => {
    setConfirmDelete(null);
    try {
      await updateDoc(doc(db, 'chats', chatId, 'messages', msg.id), { text: '', deleted: true });
    } catch (err) {
      console.error('刪除訊息失敗', err);
    }
  };

  // 已讀人數：讀到的時間晚於這則訊息的其他人（私訊只看對方，老師在旁邊看不會變成「已讀」）
  const partner = isDm ? dmPartner(chatId, me) : null;
  const readCount = (msg) => Object.entries(chat?.read || {})
    .filter(([uid, ts]) => uid !== me && (!isDm || uid === partner) && millis(ts) >= millis(msg.at)).length;

  return (
    <div className="pixel-card view-enter" style={styles.shell}>
      <div style={styles.topBar}>
        <button className="pixel-btn btn-gray" style={styles.backBtn} onClick={onBack} aria-label="返回聊天列表"><PixelIcon e="⬅" /></button>
        <span style={styles.topTitle}>{title}</span>
        {isTeacher && !isDm && (
          <button className="pixel-btn btn-paper" style={styles.newBtn} onClick={() => setShowMembers(true)}><PixelIcon e="👥" /> 成員</button>
        )}
      </div>

      <div
        ref={scrollRef}
        style={{ ...styles.scrollArea, ...styles.thread }}
        onScroll={(e) => { const b = e.currentTarget; nearBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}
      >
        {messages === null && <p style={styles.empty}><PixelIcon e="⏳" /> 載入中...</p>}
        {messages?.length === 0 && <p style={styles.empty}>還沒有訊息，來打聲招呼吧！</p>}
        {messages?.length >= count && (
          <div style={styles.daySep}>
            <button className="pixel-btn btn-paper" style={styles.newBtn} onClick={loadOlder}>看更早的訊息</button>
          </div>
        )}
        {messages?.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(toDate(prev.at), toDate(m.at));
          const mine = m.uid === me;
          return (
            <MessageRow
              key={m.id}
              msg={m}
              member={members[m.uid]}
              mine={mine}
              isDm={isDm}
              isTeacher={isTeacher}
              newDay={newDay}
              sameSender={Boolean(prev) && !newDay && prev.uid === m.uid}
              reads={mine ? readCount(m) : 0}
              onDelete={setConfirmDelete}
            />
          );
        })}
      </div>

      {hint && <div style={styles.hint} role="status">{hint}</div>}
      {amMember ? (
        blocked ? (
          <div style={styles.pausedBar}>
            <PixelIcon e="🚫" /> {muteUntil > now ? '老師暫停了你的發言' : '你暫時不能發言'}，還要 {remain >= 60 ? `${Math.ceil(remain / 60)} 分鐘` : `${remain} 秒`}
          </div>
        ) : (
          <form style={styles.inputBar} onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input
              style={styles.input}
              value={text}
              maxLength={MAX_LENGTH}
              placeholder="輸入訊息…"
              aria-label="輸入訊息"
              enterKeyHint="send"
              onChange={(e) => { setText(e.target.value); if (hint) setHint(''); }}
              onKeyDown={(e) => {
                // 注音選字時按 Enter 是在選字，不要送出
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
              }}
            />
            <button type="submit" className="pixel-btn btn-green" style={styles.sendBtn} disabled={sending || !text.trim()}>傳送</button>
          </form>
        )
      ) : (
        <div style={styles.pausedBar}>老師只能看，不在這個私訊裡</div>
      )}

      {confirmDelete && (
        <PixelDialog
          title="刪除這則訊息？"
          onClose={() => setConfirmDelete(null)}
          actions={<>
            <button className="pixel-btn btn-gray" style={styles.dialogBtn} data-autofocus onClick={() => setConfirmDelete(null)}>取消</button>
            <button className="pixel-btn btn-red" style={styles.dialogBtn} onClick={() => deleteMessage(confirmDelete)}>刪除</button>
          </>}
        >
          <p style={{ fontSize: '1.1rem' }}>「{maskProfanity(confirmDelete.text)}」<br />大家會看到「這則訊息已被老師刪除」。</p>
        </PixelDialog>
      )}
      {showMembers && <MemberPanel members={members} onClose={() => setShowMembers(false)} />}
    </div>
  );
};

// -------------------------------------------------------------------------
// 老師：暫停某位學生發言
// -------------------------------------------------------------------------
const MUTE_OPTIONS = [
  { label: '10 分鐘', ms: 10 * 60000 },
  { label: '1 小時', ms: 60 * 60000 },
  { label: '到今天結束', ms: null },
];

const MemberPanel = ({ members, onClose }) => {
  const [mutes, setMutes] = useState({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => onSnapshot(collection(db, 'chat_mutes'), (snap) => {
    setMutes(Object.fromEntries(snap.docs.map(d => [d.id, millis(d.data().until)])));
    setNow(Date.now());
  }, err => console.warn('暫停名單讀取失敗', err)), []);

  const muteFor = (uid, ms) => {
    const until = ms ? new Date(nowTime() + ms) : (() => { const d = new Date(); d.setHours(23, 59, 59, 0); return d; })();
    setDoc(doc(db, 'chat_mutes', uid), { until: Timestamp.fromDate(until) }).catch(err => console.error('暫停發言失敗', err));
  };
  const unmute = (uid) => deleteDoc(doc(db, 'chat_mutes', uid)).catch(err => console.error('解除暫停失敗', err));

  const students = Object.entries(members)
    .filter(([, m]) => !m.teacher)
    .sort((a, b) => (a[1].name || '').localeCompare(b[1].name || '', 'zh-Hant'));

  return (
    <PixelDialog title="聊天室成員" onClose={onClose} actions={<button className="pixel-btn btn-gray" style={styles.dialogBtn} onClick={onClose}>關閉</button>}>
      <div style={{ maxHeight: '55vh', overflowY: 'auto', textAlign: 'left' }}>
        {students.length === 0 && <p>還沒有學生進過聊天室。</p>}
        {students.map(([uid, m]) => {
          const until = mutes[uid] || 0;
          const muted = until > now;
          return (
            <div key={uid} style={styles.memberRow}>
              <Avatar member={m} size={36} />
              <span style={{ flex: 1, fontWeight: 'bold' }}>
                {m.name}
                {muted && <span style={styles.mutedTag}>暫停到 {fmtClock(new Date(until))}</span>}
              </span>
              {muted
                ? <button className="pixel-btn btn-green" style={styles.smallBtn} onClick={() => unmute(uid)}>解除</button>
                : MUTE_OPTIONS.map(o => (
                  <button key={o.label} className="pixel-btn btn-red" style={styles.smallBtn} onClick={() => muteFor(uid, o.ms)}>{o.label}</button>
                ))}
            </div>
          );
        })}
      </div>
    </PixelDialog>
  );
};

const styles = {
  shell: { display: 'flex', flexDirection: 'column', height: 'calc(100dvh - 110px)', minHeight: '420px', padding: 0, backgroundColor: '#f2efeb', overflow: 'hidden', fontFamily: 'var(--app-font)' },
  topBar: { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', backgroundColor: '#6e85b7', color: '#fff', borderBottom: '4px solid #4a4a4a' },
  backBtn: { minWidth: '44px', minHeight: '44px', padding: '4px 10px', fontSize: '1.1rem' },
  topTitle: { flex: 1, fontSize: '1.4rem', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  newBtn: { minHeight: '44px', padding: '4px 12px', fontSize: '1rem', whiteSpace: 'nowrap' },
  scrollArea: { flex: 1, overflowY: 'auto', WebkitOverflowScrolling: 'touch' },
  thread: { padding: '8px 12px 12px', backgroundColor: '#c9d6e8' },
  empty: { textAlign: 'center', color: '#7f8c8d', fontSize: '1.1rem', padding: '30px 10px' },
  footNote: { margin: 0, padding: '8px 12px', fontSize: '0.95rem', color: '#7f8c8d', textAlign: 'center', borderTop: '2px dashed #ccc' },

  listRow: { display: 'flex', alignItems: 'center', gap: '12px', width: '100%', padding: '10px 14px', border: 'none', borderBottom: '2px solid #e0dcd6', background: 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: '#4a4a4a' },
  groupIcon: { width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.6rem', backgroundColor: '#8ca279', border: '3px solid #4a4a4a', flexShrink: 0 },
  avatarBox: { flexShrink: 0, backgroundColor: '#fff', border: '3px solid #4a4a4a', overflow: 'hidden', boxSizing: 'content-box' },
  teacherAvatar: { flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fffbe6', border: '3px solid #4a4a4a', boxSizing: 'content-box' },
  rowMain: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' },
  rowName: { fontSize: '1.2rem', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  rowLast: { fontSize: '1rem', color: '#7f8c8d', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  rowSide: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 },
  rowTime: { fontSize: '0.9rem', color: '#7f8c8d' },
  unreadDot: { minWidth: '24px', padding: '1px 6px', backgroundColor: '#c0392b', color: '#fff', fontSize: '0.85rem', fontWeight: 'bold', textAlign: 'center', border: '2px solid #4a4a4a' },

  daySep: { display: 'flex', justifyContent: 'center', margin: '14px 0 4px' },
  dayChip: { padding: '2px 10px', backgroundColor: 'rgba(74,74,74,0.35)', color: '#fff', fontSize: '0.9rem' },
  msgRow: { display: 'flex', alignItems: 'flex-start', gap: '8px' },
  sender: { fontSize: '0.9rem', color: '#4a4a4a', margin: '0 0 3px 2px' },
  bubble: { padding: '8px 12px', fontSize: '1.15rem', lineHeight: 1.4, border: '3px solid #4a4a4a', whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowWrap: 'anywhere' },
  bubbleMine: { backgroundColor: '#b8e3a1' },
  bubbleOther: { backgroundColor: '#fff' },
  bubbleDeleted: { backgroundColor: '#e8e8e8', color: '#7f8c8d', fontStyle: 'italic', fontSize: '1rem' },
  meta: { fontSize: '0.8rem', color: '#4a4a4a', whiteSpace: 'nowrap', lineHeight: 1.3, flexShrink: 0 },
  delBtn: { border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px', fontSize: '1rem' },

  hint: { padding: '6px 12px', backgroundColor: '#fffbe6', color: '#8a6d00', fontWeight: 'bold', borderTop: '2px solid #d6b75a' },
  inputBar: { display: 'flex', gap: '8px', padding: '10px', backgroundColor: '#fff', borderTop: '4px solid #4a4a4a' },
  input: { flex: 1, minWidth: 0, minHeight: '44px', padding: '8px 10px', fontSize: '1.15rem', border: '3px solid #4a4a4a', fontFamily: 'inherit' },
  sendBtn: { minHeight: '44px', padding: '4px 16px', fontSize: '1.1rem', whiteSpace: 'nowrap' },
  pausedBar: { padding: '14px', textAlign: 'center', backgroundColor: '#fcebeb', color: '#c0392b', fontWeight: 'bold', borderTop: '4px solid #4a4a4a' },

  memberRow: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 0', borderBottom: '2px solid #eee', flexWrap: 'wrap' },
  mutedTag: { marginLeft: '8px', padding: '1px 6px', backgroundColor: '#c0392b', color: '#fff', fontSize: '0.85rem' },
  dialogBtn: { minHeight: '48px', fontSize: '1.2rem' },
  smallBtn: { minHeight: '36px', padding: '2px 8px', fontSize: '0.9rem' },
};

export default ChatRoom;
