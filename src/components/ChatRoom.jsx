import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  collection, doc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch, runTransaction, arrayUnion, arrayRemove, Timestamp, deleteDoc, deleteField, increment,
} from 'firebase/firestore';
import { db } from '../firebase';
import TitleText from './TitleText';
import PixelIcon from './PixelIcon';
import PixelDialog from './PixelDialog';
import { BattleAvatar } from './BattleVisuals';
import { avatarOf } from '../utils/battle';
import { useChatList } from '../hooks/useChatList';
import { maskProfanity, checkSend, pauseLength, MAX_LENGTH_LINK } from '../utils/chatFilter';
import {
  CLASS_CHAT, MESSAGE_PAGE, readDelay, nowTime, dmIdOf, dmPartner, toDate, millis, isUnread, fmtClock, fmtDay, sameDay, fmtListTime,
  NOTICE_MAX, HELPER_REWARDS, DAILY_REWARD, DAILY_MAX_QUESTION, dayKey, endOfDay, checkAnswer, REACTIONS,
} from '../utils/chatModel';
import { subscribeLive, subscribeMessages, readDoc } from '../utils/chatLive';
import { splitLinks, isDefaultHost, isOpenHost } from '../utils/chatLinks';
import { logInBatch } from '../utils/activityLog';
import { STICKER_PACKS, STICKERS, packItemId, ownsPack, stickerText } from '../data/stickers';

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
        email={user.email}
        myName={myName}
        members={members}
        isTeacher={isTeacher}
        coins={userData?.coins || 0}
        ownedItems={userData?.owned_items}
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
const NO_HOSTS = [];

// 文字裡的網址變成可以點的連結
// trusted：老師寫的，全部可以點；onToggleHost 只有老師有，用來開放或取消某個網站
const LinkText = ({ text, trusted = false, hosts = NO_HOSTS, onToggleHost = null }) => {
  const parts = splitLinks(text);
  const blocked = trusted ? [] : [...new Set(parts.filter(p => p.href && !isOpenHost(p.host, hosts)).map(p => p.host))];
  const opened = trusted || !onToggleHost ? [] : [...new Set(parts.filter(p => p.href && !isDefaultHost(p.host) && hosts.includes(p.host)).map(p => p.host))];
  return (
    <>
      {parts.map((p, i) => (p.href && (onToggleHost || trusted || isOpenHost(p.host, hosts))
        ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" style={styles.link}>{p.text}</a>
        : <span key={i}>{p.text}</span>))}
      {!onToggleHost && blocked.length > 0 && <span style={styles.linkNote}>老師還沒開放 {blocked.join('、')}，先不能點</span>}
      {onToggleHost && blocked.map(h => (
        <button key={h} type="button" style={styles.hostBtn} onClick={() => onToggleHost(h, true)}>讓學生也能點 {h}</button>
      ))}
      {onToggleHost && opened.map(h => (
        <button key={h} type="button" style={styles.hostBtn} onClick={() => onToggleHost(h, false)}>已開放 {h}，按這裡取消</button>
      ))}
    </>
  );
};

// 一則訊息：內容沒變就不重畫（打字、倒數、別人已讀時，其他訊息都不用動）
const MessageRow = memo(({ msg, member, mine, isDm, isTeacher, newDay, sameSender, reads, onDelete, onReward, me, canReact, onReact, hosts, onToggleHost }) => {
  const d = toDate(msg.at);
  const [picking, setPicking] = useState(false);
  const pickerRef = useRef(null);
  useEffect(() => { if (picking) pickerRef.current?.scrollIntoView({ block: 'nearest' }); }, [picking]);
  const given = Object.values(msg.reactions || {});
  const myReaction = msg.reactions?.[me];
  const chips = msg.deleted ? [] : REACTIONS.map(r => ({ ...r, n: given.filter(id => id === r.id).length })).filter(r => r.n > 0);
  const sticker = !msg.deleted && STICKERS[msg.sticker];
  const react = (id) => { setPicking(false); onReact(msg.id, myReaction === id ? null : id); };
  return (
    <div>
      {newDay && d && <div style={styles.daySep}><span style={styles.dayChip}>{fmtDay(d)}</span></div>}
      <div style={{ ...styles.msgRow, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: sameSender ? 4 : 12 }}>
        {!mine && (sameSender ? <div style={{ width: 40, flexShrink: 0 }} /> : <Avatar member={member} size={40} />)}
        <div style={{ maxWidth: '72%', display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start' }}>
          {!mine && !sameSender && !isDm && <span style={styles.sender}>{member?.name || msg.name}</span>}
          {msg.qid && !msg.deleted && <span style={styles.dailyTag}><PixelIcon e="💡" /> 今日一問</span>}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, flexDirection: mine ? 'row-reverse' : 'row' }}>
            {sticker ? <StickerArt sticker={sticker} size={88} /> : (
              <div style={{ ...styles.bubble, ...(mine ? styles.bubbleMine : styles.bubbleOther), ...(msg.deleted ? styles.bubbleDeleted : {}) }}>
                {msg.deleted ? '這則訊息已被老師刪除' : (
                  <LinkText text={maskProfanity(msg.text)} trusted={Boolean(member?.teacher) || (mine && isTeacher)} hosts={hosts} onToggleHost={onToggleHost} />
                )}
              </div>
            )}
            <div style={{ ...styles.meta, textAlign: mine ? 'right' : 'left' }}>
              {mine && reads > 0 && <div>{isDm ? '已讀' : `已讀 ${reads}`}</div>}
              <div>{msg.at ? fmtClock(d) : '傳送中'}</div>
              {isTeacher && !msg.deleted && (
                <button style={styles.delBtn} onClick={() => onDelete(msg)} aria-label="刪除這則訊息"><PixelIcon e="🗑" /></button>
              )}
              {isTeacher && !mine && !msg.deleted && !msg.reward && !member?.teacher && (
                <button style={styles.delBtn} onClick={() => onReward(msg)} aria-label="送小幫手金幣"><PixelIcon e="💰" /></button>
              )}
            </div>
            {canReact && !mine && !msg.deleted && (
              <button style={styles.reactBtn} onClick={() => setPicking(p => !p)} aria-expanded={picking} aria-label="回應這則訊息">＋<PixelIcon e="👍" /></button>
            )}
          </div>
          {msg.reward > 0 && !msg.deleted && <span style={styles.rewardTag}><PixelIcon e="🏅" /> 小幫手 ＋{msg.reward} 金幣</span>}
          {chips.length > 0 && (
            <div style={styles.chips}>
              {chips.map(r => (
                <button
                  key={r.id}
                  style={{ ...styles.chip, ...(myReaction === r.id ? styles.chipMine : {}), cursor: canReact && !mine ? 'pointer' : 'default' }}
                  disabled={!canReact || mine}
                  onClick={() => react(r.id)}
                  aria-pressed={myReaction === r.id}
                  aria-label={`${r.label} ${r.n} 人`}
                ><PixelIcon e={r.icon} /> {r.n}</button>
              ))}
            </div>
          )}
          {picking && (
            <div ref={pickerRef} style={styles.picker}>
              {REACTIONS.map(r => (
                <button key={r.id} style={{ ...styles.pickBtn, ...(myReaction === r.id ? styles.chipMine : {}) }} onClick={() => react(r.id)}>
                  <PixelIcon e={r.icon} size="1.5em" /><span>{r.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
MessageRow.displayName = 'MessageRow';

// 貼圖：像素圖加一句話
const StickerArt = ({ sticker, size }) => (
  <span style={{ ...styles.sticker, width: size }}>
    <img src={sticker.src} alt="" draggable="false" style={{ width: size * 0.72, height: size * 0.72, objectFit: 'contain', imageRendering: 'pixelated' }} />
    <span style={styles.stickerLabel}>{sticker.label}</span>
  </span>
);

const ChatThread = ({ chatId, chat, title, me, email, myName, members, isTeacher, coins, ownedItems, onBack }) => {
  const [messages, setMessages] = useState(null);
  const [count, setCount] = useState(MESSAGE_PAGE);
  const [text, setText] = useState('');
  const [hint, setHint] = useState('');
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
  const [today] = useState(() => dayKey());
  const [daily, setDaily] = useState(null);       // 老師今天出的題目
  const [answered, setAnswered] = useState(null); // null：還不知道；true／false：我回答過了沒
  const [answering, setAnswering] = useState(false);
  const [editDaily, setEditDaily] = useState(false);
  const [notice, setNotice] = useState(null);     // 老師公告
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [editNotice, setEditNotice] = useState(false);
  const [rewardTarget, setRewardTarget] = useState(null); // 老師要送小幫手金幣的訊息
  const [showStickers, setShowStickers] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isDm) return undefined;
    return subscribeLive(me, `daily/${today}`, () => doc(db, 'chat_daily', today), readDoc, setDaily,
      err => console.warn('今日一問讀取失敗', err));
  }, [me, isDm, today]);
  useEffect(() => {
    if (isDm) return undefined;
    return subscribeLive(me, 'notice', () => doc(db, 'chat_board', 'notice'), readDoc, setNotice,
      err => console.warn('公告讀取失敗', err));
  }, [me, isDm]);
  const [hosts, setHosts] = useState(NO_HOSTS); // 老師另外開放的網站
  useEffect(() => subscribeLive(me, 'links', () => doc(db, 'chat_board', 'links'), readDoc, d => setHosts(d?.hosts || NO_HOSTS),
    err => console.warn('開放網站讀取失敗', err)), [me]);
  const toggleHost = useCallback((host, open) => {
    setDoc(doc(db, 'chat_board', 'links'), { hosts: open ? arrayUnion(host) : arrayRemove(host) }, { merge: true }).catch((err) => {
      console.error('開放網站更新失敗', err);
      setHint('網站設定沒有更新，請再試一次');
    });
  }, []);
  const hasDaily = Boolean(daily);
  useEffect(() => {
    if (!hasDaily || isTeacher) return undefined;
    return subscribeLive(me, `answered/${today}`, () => doc(db, 'chat_daily', today, 'answers', me), snap => snap.exists(), setAnswered,
      err => console.warn('作答紀錄讀取失敗', err));
  }, [me, hasDaily, isTeacher, today]);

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
    } else if (!anchor && nearBottom.current) {
      box.scrollTop = box.scrollHeight; // 最後一則多了表情回應，也不要被擋住
    }
  }, [messages, me]);

  // 貼圖面板、公告、題目出現時訊息區會變矮：本來在最下面就維持在最下面
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (box && nearBottom.current && !olderAnchor.current) box.scrollTop = box.scrollHeight;
  }, [showStickers, notice, noticeOpen, daily]);

  const loadOlder = () => {
    const box = scrollRef.current;
    olderAnchor.current = { top: box.scrollTop, height: box.scrollHeight, length: messages.length };
    nearBottom.current = false;
    setCount(c => c + MESSAGE_PAGE);
  };

  // 已讀：看到別人的新訊息，就把自己讀到的時間記下來（合併寫入，見 readDelay）
  const flushRead = useCallback(() => {
    if (!readTimer.current) return;
    clearTimeout(readTimer.current);
    readTimer.current = null;
    const write = isDm
      ? updateDoc(doc(db, 'chats', chatId), { [`read.${me}`]: serverTimestamp() })
      : setDoc(doc(db, 'chats', chatId, 'reads', me), { at: serverTimestamp() });
    write.catch(err => console.warn('已讀更新失敗', err));
  }, [chatId, me, isDm]);

  // 全班群組的「已讀 N」：只有自己有發言才需要，打開時、發言後 5 秒和 30 秒各查一次
  // 不做即時監聽：全班都在線上時，每一則訊息會變成好幾百次讀取
  const [classReads, setClassReads] = useState({});
  const myLastId = [...(messages || [])].reverse().find(m => m.uid === me)?.id;
  useEffect(() => {
    if (isDm || !myLastId) return undefined;
    let alive = true;
    const load = () => getDocs(collection(db, 'chats', chatId, 'reads')).then((snap) => {
      if (alive) setClassReads(Object.fromEntries(snap.docs.map(d => [d.id, d.data().at])));
    }).catch(err => console.warn('已讀讀取失敗', err));
    load();
    const timers = [5000, 30000].map(ms => setTimeout(load, ms));
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [isDm, chatId, myLastId]);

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

  // 傳文字或貼圖；貼圖不會動到還沒送出的字
  const send = async (sticker = null) => {
    if (blocked || !amMember) return;
    const clean = sticker ? stickerText(sticker) : text.trim();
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
    const isAnswer = !sticker && answering && answered === false;
    if (isAnswer) {
      const problem = t >= millis(daily?.endsAt) ? '今天的題目已經結束了' : checkAnswer(clean, masked);
      if (problem) {
        setHint(problem);
        if (t >= millis(daily?.endsAt)) setAnswering(false);
        return;
      }
    }
    // 先清空輸入框，不等資料庫回應（訊息會馬上出現在畫面上）；失敗再把字放回去
    recent.current = [...recent.current, { text: clean, at: t }].slice(-10);
    if (sticker) setShowStickers(false);
    else setText('');
    if (isAnswer) setAnswering(false);
    setHint(masked !== clean ? '有不好聽的字，已經幫你變成 ***' : '');
    try {
      const batch = writeBatch(db);
      batch.set(doc(collection(db, 'chats', chatId, 'messages')), { uid: me, name: myName, text: masked, at: serverTimestamp(), ...(isAnswer ? { qid: today } : {}), ...(sticker ? { sticker: sticker.id } : {}) });
      batch.set(doc(db, 'chats', chatId), {
        type: isDm ? 'dm' : 'class',
        ...(isDm ? { members: chatId.split('_').slice(1) } : {}),
        lastText: masked.slice(0, 60),
        lastName: myName,
        lastUid: me,
        lastAt: serverTimestamp(),
      }, { merge: true });
      if (isAnswer) {
        // 作答紀錄、金幣、異動紀錄跟訊息一起寫：要嘛都成功、要嘛都不寫，不會重複領
        batch.set(doc(db, 'chat_daily', today, 'answers', me), { uid: me, at: serverTimestamp() });
        batch.update(doc(db, 'users', me), { coins: increment(DAILY_REWARD) });
        logInBatch(batch, { uid: me, email, type: 'coins', delta: DAILY_REWARD, reason: '今日一問' });
      }
      await batch.commit();
      if (isAnswer) setHint(`謝謝你的回答，得到 ${DAILY_REWARD} 金幣！`);
    } catch (err) {
      console.error('訊息送出失敗', err);
      if (!sticker) setText(cur => cur || clean);
      if (isAnswer) setAnswering(true);
      setHint(err?.code === 'permission-denied' ? '現在不能發言，可能被老師暫停了' : '沒有送出去，請再試一次');
    }
  };

  const reactTo = useCallback((msgId, id) => {
    updateDoc(doc(db, 'chats', chatId, 'messages', msgId), { [`reactions.${me}`]: id || deleteField() }).catch((err) => {
      console.warn('表情回應失敗', err);
      setHint('表情沒有送出去，請再試一次');
    });
  }, [chatId, me]);

  // 老師出題：同時在群組發一則訊息，同學首頁的聊天室按鈕就會出現驚嘆號
  const publishDaily = async (question) => {
    const batch = writeBatch(db);
    const line = `【今日一問】${question}`;
    batch.set(doc(db, 'chat_daily', today), { question, endsAt: Timestamp.fromDate(endOfDay()) });
    batch.set(doc(collection(db, 'chats', CLASS_CHAT, 'messages')), { uid: me, name: myName, text: line, at: serverTimestamp() });
    batch.set(doc(db, 'chats', CLASS_CHAT), { type: 'class', lastText: line.slice(0, 60), lastName: myName, lastUid: me, lastAt: serverTimestamp() }, { merge: true });
    await batch.commit();
  };

  // 老師公告：置頂；要通知的話同時在群組發一則，同學首頁才會出現驚嘆號
  const publishNotice = async (body, notify) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'chat_board', 'notice'), { text: body, at: serverTimestamp() });
    if (notify) {
      const line = `【公告】${body}`;
      batch.set(doc(collection(db, 'chats', CLASS_CHAT, 'messages')), { uid: me, name: myName, text: line, at: serverTimestamp() });
      batch.set(doc(db, 'chats', CLASS_CHAT), { type: 'class', lastText: line.slice(0, 60), lastName: myName, lastUid: me, lastAt: serverTimestamp() }, { merge: true });
    }
    await batch.commit();
  };

  // 小幫手金幣：用 transaction 確認這則還沒送過，金幣、標記、異動紀錄一起寫
  const giveReward = async (msg, amount) => {
    const msgRef = doc(db, 'chats', chatId, 'messages', msg.id);
    const userRef = doc(db, 'users', msg.uid);
    await runTransaction(db, async (tx) => {
      const [m, u] = [await tx.get(msgRef), await tx.get(userRef)];
      if (!m.exists() || m.data().deleted) throw new Error('gone');
      if (m.data().reward) throw new Error('given');
      if (!u.exists()) throw new Error('no-user');
      tx.update(msgRef, { reward: amount });
      tx.update(userRef, { coins: increment(amount) });
      logInBatch(tx, { uid: msg.uid, email: u.data().email, type: 'coins', delta: amount, reason: '聊天室小幫手獎勵' });
    });
  };

  // 買貼圖組：用資料庫裡當下的餘額計算，和商城一樣
  const buyPack = (pack) => runTransaction(db, async (tx) => {
    const userRef = doc(db, 'users', me);
    const data = (await tx.get(userRef)).data() || {};
    if (ownsPack(pack, data.owned_items)) throw new Error('owned');
    if ((data.coins || 0) < pack.price) throw new Error('not-enough');
    tx.update(userRef, { coins: data.coins - pack.price, owned_items: arrayUnion(packItemId(pack.id)) });
    logInBatch(tx, { uid: me, email, type: 'purchase', delta: -pack.price, reason: `購買貼圖「${pack.name}」`, item: packItemId(pack.id) });
  });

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
  const reads = isDm ? (chat?.read || {}) : { ...chat?.read, ...classReads };
  const readCount = (msg) => Object.entries(reads)
    .filter(([uid, ts]) => uid !== me && (!isDm || uid === partner) && millis(ts) >= millis(msg.at)).length;

  return (
    <div className="pixel-card view-enter" style={styles.shell}>
      <div style={styles.topBar}>
        <button className="pixel-btn btn-gray" style={styles.backBtn} onClick={onBack} aria-label="返回聊天列表"><PixelIcon e="⬅" /></button>
        <span style={styles.topTitle}>{title}</span>
        {isTeacher && !isDm && (
          <button className="pixel-btn btn-green" style={styles.newBtn} onClick={() => setEditNotice(true)}><PixelIcon e="📋" /> 公告</button>
        )}
        {isTeacher && !isDm && (
          <button className="pixel-btn btn-yellow" style={styles.newBtn} onClick={() => setEditDaily(true)}><PixelIcon e="💡" /> 今日一問</button>
        )}
        {isTeacher && !isDm && (
          <button className="pixel-btn btn-paper" style={styles.newBtn} onClick={() => setShowMembers(true)}><PixelIcon e="👥" /> 成員</button>
        )}
      </div>

      {notice?.text && (
        <div style={styles.noticeBar}>
          <button style={styles.noticeHead} onClick={() => setNoticeOpen(o => !o)} aria-expanded={noticeOpen}>
            <b><PixelIcon e="📋" /> 老師公告</b>
            <span>{fmtListTime(toDate(notice.at))} · {noticeOpen ? '收起' : '看全部'}</span>
          </button>
          <span style={{ ...styles.noticeText, ...(noticeOpen ? styles.noticeFull : styles.noticeClamp) }}><LinkText text={notice.text} trusted /></span>
        </div>
      )}

      {daily && (
        <div style={styles.dailyBar}>
          <span style={styles.dailyText}><PixelIcon e="💡" /> <b>今日一問：</b><LinkText text={daily.question} trusted /></span>
          {!isTeacher && answered === true && <span style={styles.dailyDone}><PixelIcon e="✅" /> 已回答</span>}
          {!isTeacher && answered === false && !blocked && (
            <button
              className={`pixel-btn ${answering ? 'btn-gray' : 'btn-yellow'}`}
              style={styles.newBtn}
              onClick={() => { setAnswering(!answering); setHint(''); if (!answering) inputRef.current?.focus(); }}
            >{answering ? '先不回答' : <>回答 ＋{DAILY_REWARD} <PixelIcon e="💰" /></>}</button>
          )}
        </div>
      )}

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
              onReward={setRewardTarget}
              me={me}
              canReact={amMember}
              onReact={reactTo}
              hosts={hosts}
              onToggleHost={isTeacher ? toggleHost : null}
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
          <>
          {showStickers && <StickerPanel isTeacher={isTeacher} coins={coins} ownedItems={ownedItems} onSend={send} onBuy={buyPack} />}
          <form style={styles.inputBar} onSubmit={(e) => { e.preventDefault(); send(); }}>
            <button type="button" className={`pixel-btn ${showStickers ? 'btn-gray' : 'btn-paper'}`} style={styles.stickerBtn} aria-expanded={showStickers} onClick={() => setShowStickers(o => !o)}>貼圖</button>
            <input
              ref={inputRef}
              style={{ ...styles.input, ...(answering ? styles.inputAnswering : {}) }}
              value={text}
              maxLength={MAX_LENGTH_LINK}
              placeholder={answering ? '回答今日一問…' : '輸入訊息…'}
              aria-label={answering ? '回答今日一問' : '輸入訊息'}
              enterKeyHint="send"
              onChange={(e) => { setText(e.target.value); if (hint) setHint(''); }}
              onKeyDown={(e) => {
                // 注音選字時按 Enter 是在選字，不要送出
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
              }}
            />
            <button type="submit" className="pixel-btn btn-green" style={styles.sendBtn} disabled={!text.trim()}>傳送</button>
          </form>
          </>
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
      {editDaily && <DailyEditor current={daily?.question || ''} onPublish={publishDaily} onClose={() => setEditDaily(false)} />}
      {editNotice && <NoticeEditor current={notice?.text || ''} onPublish={publishNotice} onRemove={() => deleteDoc(doc(db, 'chat_board', 'notice'))} onClose={() => setEditNotice(false)} />}
      {rewardTarget && <RewardDialog msg={rewardTarget} name={members[rewardTarget.uid]?.name || rewardTarget.name} onGive={giveReward} onClose={() => setRewardTarget(null)} />}
      {showMembers && <MemberPanel members={members} onClose={() => setShowMembers(false)} />}
    </div>
  );
};

// -------------------------------------------------------------------------
// 貼圖面板：上面選組，下面點一張就送出；還沒買的組可以先看，再決定要不要買
// -------------------------------------------------------------------------
const StickerPanel = ({ isTeacher, coins, ownedItems, onSend, onBuy }) => {
  const [packId, setPackId] = useState(STICKER_PACKS[0].id);
  const [confirming, setConfirming] = useState(false);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState('');
  const pack = STICKER_PACKS.find(p => p.id === packId);
  const owned = isTeacher || ownsPack(pack, ownedItems);
  const lacking = pack.price - coins;

  const buy = async () => {
    setBuying(true);
    setError('');
    // 網路斷掉時可能一直等不到回應，8 秒後先放開按鈕
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000));
    try {
      await Promise.race([onBuy(pack), timeout]);
      setConfirming(false);
    } catch (err) {
      console.error('購買貼圖失敗', err);
      setError(
        err.message === 'not-enough' ? '金幣不夠喔，可能剛剛在別的地方花掉了。'
        : err.message === 'owned' ? '你已經有這組貼圖囉！'
        : err.message === 'timeout' ? '網路好像不太穩，請等一下再看看。如果金幣已經扣掉，貼圖也會出現。'
        : '購買沒有成功，金幣沒有被扣，請再試一次。'
      );
    }
    setBuying(false);
  };

  return (
    <div style={styles.stickerPanel}>
      <div style={styles.packTabs}>
        {STICKER_PACKS.map(p => (
          <button key={p.id} type="button" aria-pressed={p.id === packId} style={{ ...styles.packTab, ...(p.id === packId ? styles.chipMine : {}) }} onClick={() => setPackId(p.id)}>{p.name}</button>
        ))}
      </div>
      {!owned && (
        <div style={styles.packBuy}>
          <span>{lacking > 0 ? `還差 ${lacking} 金幣` : '買一次，永久可用'}</span>
          <button type="button" className="pixel-btn btn-yellow" style={styles.newBtn} disabled={lacking > 0} onClick={() => { setError(''); setConfirming(true); }}><PixelIcon e="💰" /> {pack.price} 買這組</button>
        </div>
      )}
      <div style={styles.stickerGrid}>
        {pack.stickers.map(s => (
          <button key={s.id} type="button" disabled={!owned} style={{ ...styles.stickerPick, ...(owned ? {} : styles.stickerLocked) }} onClick={() => onSend(s)}>
            <StickerArt sticker={s} size={68} />
          </button>
        ))}
      </div>
      {confirming && (
        <PixelDialog
          title="買這組貼圖？"
          onClose={() => { if (!buying) setConfirming(false); }}
          actions={<>
            <button className="pixel-btn btn-gray" style={styles.dialogBtn} data-autofocus disabled={buying} onClick={() => setConfirming(false)}>再想想</button>
            <button className="pixel-btn btn-green" style={styles.dialogBtn} disabled={buying} onClick={buy}>{buying ? '購買中…' : `花 ${pack.price} 金幣買`}</button>
          </>}
        >
          <p>「{pack.name}」一共 {pack.stickers.length} 張。<br />你有 {coins} 金幣，買完剩 {coins - pack.price} 金幣。</p>
          {error && <p role="alert" style={styles.dialogError}>{error}</p>}
        </PixelDialog>
      )}
    </div>
  );
};

// -------------------------------------------------------------------------
// 老師：公告置頂
// -------------------------------------------------------------------------
const NoticeEditor = ({ current, onPublish, onRemove, onClose }) => {
  const [body, setBody] = useState(current);
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const clean = body.trim();
  const run = async (job) => {
    setSaving(true);
    setError('');
    try {
      await job();
      onClose();
    } catch (err) {
      console.error('公告更新失敗', err);
      setError(err?.code === 'permission-denied' ? '沒有更新，請確認 Firestore 規則已更新' : '沒有更新，請再試一次');
      setSaving(false);
    }
  };
  return (
    <PixelDialog
      title="老師公告"
      onClose={() => { if (!saving) onClose(); }}
      actions={<>
        <button className="pixel-btn btn-green" style={styles.dialogBtn} disabled={saving || !clean || clean === current} onClick={() => run(() => onPublish(clean, notify))}>{saving ? '處理中…' : '置頂公告'}</button>
        {current && <button className="pixel-btn btn-red" style={styles.dialogBtn} disabled={saving} onClick={() => run(onRemove)}>撤下目前公告</button>}
        <button className="pixel-btn btn-gray" style={styles.dialogBtn} disabled={saving} onClick={onClose}>取消</button>
      </>}
    >
      <textarea
        data-autofocus
        style={styles.dailyInput}
        rows={5}
        maxLength={NOTICE_MAX}
        value={body}
        placeholder={'例如：\n1. 國習 p.32～33\n2. 明天帶水彩用具'}
        aria-label="公告內容"
        onChange={(e) => setBody(e.target.value)}
      />
      <label style={styles.notifyRow}>
        <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} style={{ width: 22, height: 22 }} />
        同時在群組發一則，提醒大家來看
      </label>
      {error && <p role="alert" style={styles.dialogError}>{error}</p>}
    </PixelDialog>
  );
};

// -------------------------------------------------------------------------
// 老師：送小幫手金幣（一則訊息只能送一次）
// -------------------------------------------------------------------------
const RewardDialog = ({ msg, name, onGive, onClose }) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const give = async (amount) => {
    setSaving(true);
    setError('');
    try {
      await onGive(msg, amount);
      onClose();
    } catch (err) {
      console.error('小幫手獎勵失敗', err);
      setError(
        err.message === 'given' ? '這則訊息已經送過了。'
        : err.message === 'gone' ? '這則訊息已經被刪除了。'
        : err.message === 'no-user' ? '找不到這位同學的帳號，金幣沒有送出。'
        : '沒有送出，請再試一次。'
      );
      setSaving(false);
    }
  };
  return (
    <PixelDialog
      title="小幫手獎勵"
      onClose={() => { if (!saving) onClose(); }}
      actions={<>
        <div style={{ display: 'flex', gap: 10 }}>
          {HELPER_REWARDS.map(n => (
            <button key={n} className="pixel-btn btn-yellow" style={{ ...styles.dialogBtn, flex: 1 }} disabled={saving} onClick={() => give(n)}>＋{n}</button>
          ))}
        </div>
        <button className="pixel-btn btn-gray" style={styles.dialogBtn} data-autofocus disabled={saving} onClick={onClose}>取消</button>
      </>}
    >
      <p>送金幣給 <b>{name}</b>：<br />「{maskProfanity(msg.text)}」</p>
      <p style={{ fontSize: '1rem', margin: '8px 0 0' }}>全班都會看到這則得到小幫手獎勵，一則只能送一次。</p>
      {error && <p role="alert" style={styles.dialogError}>{error}</p>}
    </PixelDialog>
  );
};

// -------------------------------------------------------------------------
// 老師：出今日一問
// -------------------------------------------------------------------------
const DailyEditor = ({ current, onPublish, onClose }) => {
  const [question, setQuestion] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const clean = question.trim();
  const publish = async () => {
    setSaving(true);
    setError('');
    try {
      await onPublish(clean);
      onClose();
    } catch (err) {
      console.error('今日一問發布失敗', err);
      setError(err?.code === 'permission-denied' ? '沒有發布，請確認 Firestore 規則已更新' : '沒有發布，請再試一次');
      setSaving(false);
    }
  };
  return (
    <PixelDialog
      title="今日一問"
      onClose={() => { if (!saving) onClose(); }}
      actions={<>
        <button className="pixel-btn btn-green" style={styles.dialogBtn} disabled={saving || !clean || clean === current} onClick={publish}>{saving ? '發布中…' : '發布給全班'}</button>
        <button className="pixel-btn btn-gray" style={styles.dialogBtn} disabled={saving} onClick={onClose}>取消</button>
      </>}
    >
      <textarea
        data-autofocus
        style={styles.dailyInput}
        rows={3}
        maxLength={DAILY_MAX_QUESTION}
        value={question}
        placeholder="例如：今天自然課最讓你驚訝的是什麼？"
        aria-label="今天的題目"
        onChange={(e) => setQuestion(e.target.value)}
      />
      <p style={{ fontSize: '1rem', margin: '8px 0 0' }}>
        每位同學第一次回答得 {DAILY_REWARD} 金幣，到今天結束為止。{current && '今天已經出過題：修改後，回答過的同學不能再領一次。'}
      </p>
      {error && <p role="alert" style={{ color: '#c0392b', fontWeight: 'bold', margin: '8px 0 0' }}>{error}</p>}
    </PixelDialog>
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
  topBar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', padding: '10px 12px', backgroundColor: '#6e85b7', color: '#fff', borderBottom: '4px solid #4a4a4a' },
  backBtn: { minWidth: '44px', minHeight: '44px', padding: '4px 10px', fontSize: '1.1rem' },
  topTitle: { flex: '1 0 40%', minWidth: 0, fontSize: '1.4rem', fontWeight: 'bold', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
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

  reactBtn: { display: 'inline-flex', alignItems: 'center', minWidth: '40px', minHeight: '36px', justifyContent: 'center', border: 'none', background: 'transparent', cursor: 'pointer', padding: '2px 4px', fontSize: '0.95rem', color: '#4a4a4a', fontFamily: 'inherit', opacity: 0.75, flexShrink: 0 },
  chips: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' },
  chip: { minHeight: '30px', padding: '1px 8px', border: '2px solid #4a4a4a', backgroundColor: '#fff', color: '#4a4a4a', fontSize: '0.95rem', fontFamily: 'inherit' },
  chipMine: { backgroundColor: '#ffe9a8' },
  picker: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px', padding: '4px', backgroundColor: '#fff', border: '3px solid #4a4a4a' },
  pickBtn: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', minWidth: '52px', minHeight: '48px', padding: '4px', border: 'none', background: 'transparent', color: '#4a4a4a', fontSize: '0.85rem', fontFamily: 'inherit', cursor: 'pointer' },
  noticeBar: { display: 'block', width: '100%', padding: '8px 12px', border: 'none', borderBottom: '3px solid #4a4a4a', backgroundColor: '#e6ecdf', color: '#4a4a4a', flexShrink: 0, boxSizing: 'border-box' },
  noticeHead: { width: '100%', minHeight: '36px', padding: 0, border: 'none', background: 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '1rem', marginBottom: '2px' },
  noticeText: { fontSize: '1.15rem', lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  noticeClamp: { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' },
  noticeFull: { display: 'block', maxHeight: '35vh', overflowY: 'auto' },
  notifyRow: { display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', marginTop: '6px', fontSize: '1rem', textAlign: 'left' },
  dialogError: { color: '#c0392b', fontWeight: 'bold', margin: '8px 0 0' },
  rewardTag: { fontSize: '0.9rem', fontWeight: 'bold', color: '#4a4a4a', backgroundColor: '#ffe9a8', border: '2px solid #4a4a4a', padding: '1px 8px', marginTop: '4px' },
  sticker: { display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '4px' },
  stickerLabel: { padding: '0 6px', backgroundColor: '#fff', border: '2px solid #4a4a4a', color: '#4a4a4a', fontSize: '0.95rem', fontWeight: 'bold', whiteSpace: 'nowrap' },
  stickerBtn: { minHeight: '44px', padding: '4px 10px', fontSize: '1rem', whiteSpace: 'nowrap' },
  stickerPanel: { backgroundColor: '#f2efeb', borderTop: '4px solid #4a4a4a', padding: '8px 10px', flexShrink: 0 },
  packTabs: { display: 'flex', gap: '6px', marginBottom: '8px' },
  packTab: { flex: 1, minHeight: '44px', padding: '2px 6px', border: '2px solid #4a4a4a', backgroundColor: '#fff', color: '#4a4a4a', fontSize: '1rem', fontWeight: 'bold', fontFamily: 'inherit', cursor: 'pointer' },
  packBuy: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '8px', fontSize: '1rem', color: '#4a4a4a' },
  stickerGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: '6px', maxHeight: '190px', overflowY: 'auto' },
  stickerPick: { display: 'flex', justifyContent: 'center', padding: '6px 0', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' },
  stickerLocked: { opacity: 0.45, cursor: 'default' },
  dailyBar: { display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', backgroundColor: '#fffbe6', color: '#4a4a4a', borderBottom: '3px solid #4a4a4a' },
  dailyText: { flex: 1, minWidth: 0, fontSize: '1.1rem', lineHeight: 1.4, overflowWrap: 'anywhere' },
  link: { color: '#1f4e9e', textDecoration: 'underline', wordBreak: 'break-all' },
  linkNote: { display: 'block', marginTop: '4px', fontSize: '0.9rem', color: '#6b6b6b' },
  hostBtn: { display: 'block', marginTop: '6px', minHeight: '36px', padding: '2px 8px', border: '2px solid #4a4a4a', backgroundColor: '#ffe9a8', color: '#4a4a4a', fontSize: '0.9rem', fontFamily: 'inherit', textAlign: 'left', overflowWrap: 'anywhere', cursor: 'pointer' },
  dailyDone: { whiteSpace: 'nowrap', fontWeight: 'bold', color: '#4f6b3a' },
  dailyTag: { fontSize: '0.85rem', fontWeight: 'bold', color: '#4a4a4a', backgroundColor: '#ffe9a8', padding: '1px 6px', marginBottom: '3px' },
  dailyInput: { width: '100%', boxSizing: 'border-box', padding: '10px', fontSize: '1.15rem', border: '3px solid #4a4a4a', fontFamily: 'inherit', resize: 'vertical' },
  inputAnswering: { backgroundColor: '#fffbe6' },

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
