import { useState, useEffect } from 'react';
import TitleText from './TitleText';
import { addDoc, collection, doc, getDoc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { TEAM_LABELS, TEAM_COLORS } from '../utils/battle';
import BattleResults from './BattleResults';
import { BattleAvatar, TeamBattleBar, Confetti, SoundToggle, Ico } from './BattleVisuals';
import { playSound } from '../utils/battleSound';
import PixelIcon from './PixelIcon';

// 同一題只寫一次作答紀錄（重新整理後也不重複；同一台平板換帳號也分開記）
const loggedKey = (gameId, uid, qIndex) => `battle-logged-${gameId}-${uid}-${qIndex}`;
const wasLogged = (key) => { try { return sessionStorage.getItem(key) === '1'; } catch { return false; } };
const markLogged = (key) => { try { sessionStorage.setItem(key, '1'); } catch { /* 私密瀏覽等情況略過 */ } };

// =========================================================================
// 🌟 搶答對抗：學生端（老師開房後自動跳進來）
// 學生只負責「進場」與「送出答案」，計分、排名都由老師端算好寫回來
// =========================================================================
const BattlePlayer = ({ user, battle, onLeave }) => {
  const gameId = battle.id;
  const { status, mode } = battle;
  const qIndex = battle.qIndex ?? -1;
  const current = battle.current || {};
  const { questionId, content: questionContent, subject: questionSubject, unit: questionUnit } = current;
  const reveal = status === 'reveal' && battle.reveal?.qIndex === qIndex ? battle.reveal : null;

  const [me, setMe] = useState(null); // 自己的玩家資料（隊伍、分數、名次）
  const [players, setPlayers] = useState([]); // 等待室顯示已進場同學的頭像
  // 這一題選了什麼／送出失敗訊息／剩幾秒：都記住是哪一題的，換題時自動歸零
  const [answer, setAnswer] = useState({ qIndex: -1, choice: null, error: null });
  const [sending, setSending] = useState(false);
  const [tick, setTick] = useState({ qIndex: -1, remaining: 0 });
  const myChoice = answer.qIndex === qIndex ? answer.choice : null;
  const sendError = answer.qIndex === qIndex ? answer.error : null;

  // 進場：第一次進來建立自己的玩家資料，斷線重連就沿用原本的分數與隊伍
  useEffect(() => {
    const playerRef = doc(db, 'battles', gameId, 'players', user.uid);
    let cancelled = false;
    (async () => {
      try {
        const existing = await getDoc(playerRef);
        if (existing.exists() || cancelled) return;
        const profile = await getDoc(doc(db, 'users', user.uid));
        const name = profile.data()?.name || user.displayName || '未命名學生';
        await setDoc(playerRef, { uid: user.uid, name, joinedAt: serverTimestamp() });
      } catch (e) {
        console.error('加入對抗失敗', e);
      }
    })();
    const unsubMe = onSnapshot(playerRef, (snap) => setMe(snap.exists() ? snap.data() : null));
    const unsubCount = onSnapshot(collection(db, 'battles', gameId, 'players'), (snap) => setPlayers(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
    return () => { cancelled = true; unsubMe(); unsubCount(); };
  }, [gameId, user]);

  // 換題時查看這題是否已經作答過（斷線重連的情況）
  useEffect(() => {
    if (qIndex < 0) return;
    getDoc(doc(db, 'battles', gameId, 'answers', `${user.uid}_${qIndex}`))
      .then((snap) => { if (snap.exists()) setAnswer({ qIndex, choice: snap.data().choice, error: null }); })
      .catch(() => { /* 讀不到就當作還沒作答 */ });
  }, [gameId, qIndex, user.uid]);

  // 倒數：從這台平板看到題目的那一刻開始算
  const timeLimit = battle.timeLimit;
  useEffect(() => {
    if (status !== 'question') return undefined;
    const shownAt = Date.now();
    const timer = setInterval(() => {
      setTick({ qIndex, remaining: Math.max(0, timeLimit - Math.floor((Date.now() - shownAt) / 1000)) });
    }, 250);
    return () => clearInterval(timer);
  }, [status, qIndex, timeLimit]);

  // 公布答案時，把這題寫進作答紀錄（數據分析的錯誤率會一起算進去）
  useEffect(() => {
    if (!reveal || !myChoice) return;
    const key = loggedKey(gameId, user.uid, qIndex);
    if (wasLogged(key)) return;
    markLogged(key);
    addDoc(collection(db, 'quiz_logs'), {
      userId: user.uid,
      userName: me?.name || user.displayName || '未知學生',
      questionId,
      questionContent,
      subject: questionSubject || battle.subject,
      unit: questionUnit || '未分類',
      isCorrectFirstTry: myChoice === reveal.correct,
      source: 'battle',
      timestamp: new Date().toISOString(),
    }).catch(e => console.error('作答紀錄上傳失敗', e));
  }, [reveal, myChoice, gameId, qIndex, user, me?.name, questionId, questionContent, questionSubject, questionUnit, battle.subject]);

  const sendAnswer = async (choice) => {
    if (myChoice || sending || status !== 'question') return;
    playSound('select');
    setSending(true);
    setAnswer({ qIndex, choice, error: null });
    try {
      await setDoc(doc(db, 'battles', gameId, 'answers', `${user.uid}_${qIndex}`), {
        uid: user.uid, qIndex, choice, answeredAt: serverTimestamp(),
      });
    } catch (e) {
      console.error('送出答案失敗', e);
      setAnswer({ qIndex, choice: null, error: '答案沒有送出去，請再點一次！' });
    }
    setSending(false);
  };

  // 🔊 各流程音效：進場、出題、最後 5 秒滴答、時間到、答對／答錯、結算
  const tickRemaining = tick.qIndex === qIndex ? tick.remaining : null;
  const revealKey = reveal ? qIndex : null;
  const gotRight = reveal ? myChoice === reveal.correct : null;
  useEffect(() => { if (status === 'lobby') playSound('join'); }, [status, gameId]);
  useEffect(() => { if (status === 'question') playSound(qIndex === 0 ? 'start' : 'question'); }, [status, qIndex]);
  useEffect(() => {
    if (status !== 'question' || myChoice || tickRemaining == null) return;
    if (tickRemaining === 0) playSound('timeUp');
    else if (tickRemaining <= 5) playSound('tick');
  }, [status, myChoice, tickRemaining]);
  useEffect(() => { if (revealKey != null) playSound(gotRight ? 'correct' : 'wrong'); }, [revealKey, gotRight]);
  useEffect(() => { if (status === 'ended') playSound('fanfare'); }, [status]);

  const team = me?.team;
  const teamBanner = mode === 'team' && team && (
    <div style={{ ...styles.teamBanner, backgroundColor: TEAM_COLORS[team] }}>你是{TEAM_LABELS[team]}！</div>
  );

  // --- 等待室 ---
  if (status === 'lobby') {
    return (
      <div style={styles.container}>
        <SoundToggle />
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}><Ico n="battle" /> <TitleText text="搶答對抗" /></h2>
          {teamBanner}
          <p style={styles.lead}>
            {mode === 'team' ? '紅藍兩隊比平均分，' : ''}答對越快分數越高！<br />
            老師按下開始就出題，每題 {battle.timeLimit} 秒，共 {battle.questionCount} 題。
          </p>
          {me && (
            <div className="battle-pop" style={styles.meCard}>
              <BattleAvatar avatar={me.avatar} size={96} />
              <span style={styles.meName}>{me.name}</span>
            </div>
          )}
          <div className="pixel-box" style={styles.waitBox}><Ico n="timer" /> 等老師開始...（已進場 {players.length} 人）</div>
          <div style={styles.lobbyGrid}>
            {players.filter(p => p.id !== user.uid).map(p => (
              <div key={p.id} className="battle-pop" style={styles.lobbyTile}>
                <BattleAvatar avatar={p.avatar} size={48} />
                <span style={styles.lobbyName}>{p.name}</span>
              </div>
            ))}
          </div>
          <p style={styles.hint}><Ico n="hint" /> 去商城換上喜歡的造型，對抗時大家都看得到喔！</p>
        </div>
      </div>
    );
  }

  // --- 結算 ---
  if (status === 'ended') {
    return (
      <div style={styles.container}>
        <SoundToggle />
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}><Ico n="finish" /> <TitleText text="對抗結束！" /></h2>
          {(me?.rank <= 3 || (mode === 'team' && team && battle.results?.winner === team)) && <Confetti burstKey={`${gameId}-end`} amount={180} />}
          <BattleResults results={battle.results} me={me?.rank ? { rank: me.rank, score: me.score || 0, reward: me.reward?.total || 0 } : null} />
          <button className="pixel-btn btn-ghost" style={{ ...styles.actionBtn, marginTop: '24px' }} onClick={onLeave}><PixelIcon e="⬅" /> <TitleText text="回主頁" /></button>
        </div>
      </div>
    );
  }

  // --- 出題中／公布答案 ---
  const remaining = tick.qIndex === qIndex ? tick.remaining : battle.timeLimit;
  const timeUp = status === 'question' && remaining <= 0;
  const locked = !!myChoice || !!reveal || timeUp;
  const gotIt = reveal && myChoice === reveal.correct;
  const myGain = me?.lastQIndex === qIndex ? me.lastGain || 0 : 0;

  return (
    <div style={styles.container}>
      <SoundToggle />
      <div className="pixel-card" style={styles.card}>
        <div style={styles.playHeader}>
          <span style={styles.roundLabel}>第 {qIndex + 1} / {battle.questionCount} 題</span>
          {mode === 'team' && team && <span style={{ ...styles.teamPill, backgroundColor: TEAM_COLORS[team] }}>{TEAM_LABELS[team]}</span>}
          {status === 'question' && (
            <span key={remaining <= 5 ? remaining : 'calm'} className={`pixel-badge ${remaining <= 5 ? 'battle-pulse' : ''}`} style={{ ...styles.timer, ...(remaining <= 5 ? styles.timerUrgent : null) }} aria-label={`剩 ${remaining} 秒`}><Ico n="timer" /> {remaining}</span>
          )}
        </div>

        {gotIt && <Confetti burstKey={`${gameId}-${qIndex}`} />}
        <div key={`q-${qIndex}`} className="battle-pop" style={styles.qBox}>
          {current.imageUrl && <img src={current.imageUrl} alt="題目附圖" style={styles.qImage} />}
          <div style={styles.qText}>{current.content}</div>
        </div>

        <div style={styles.optionsGrid}>
          {['A', 'B', 'C', 'D'].filter(opt => current.options?.[opt]).map(opt => {
            const isCorrect = reveal && reveal.correct === opt;
            const isMine = myChoice === opt;
            return (
              <button
                key={`${qIndex}-${opt}`}
                className={`pixel-btn btn-paper ${isMine ? 'is-pressed' : ''} ${locked ? 'is-locked' : ''} ${isCorrect ? 'battle-correct' : reveal && isMine ? 'battle-shake' : 'battle-option-in'}`}
                style={{ ...styles.optBtn, ...(isCorrect ? styles.optCorrect : null), ...(reveal && isMine && !isCorrect ? styles.optWrong : null) }}
                aria-pressed={isMine}
                aria-disabled={locked}
                onClick={() => sendAnswer(opt)}
              >
                <span style={styles.optLetter}>{opt}</span>
                <span style={{ flex: 1 }}>{current.options[opt]}</span>
                {reveal && isCorrect && <Ico n="correct" size="1.4em" />}
                {reveal && isMine && !isCorrect && <Ico n="wrong" size="1.4em" />}
              </button>
            );
          })}
        </div>

        <div style={styles.statusBar} role="status">
          {sendError && <div style={styles.error}>{sendError}</div>}
          {!reveal && !sendError && (
            myChoice ? <div className="pixel-box" style={styles.waitBox}><Ico n="correct" /> 已送出 {myChoice}，等大家作答...</div>
              : timeUp ? <div className="pixel-box" style={styles.waitBox}><Ico n="timer" /> 時間到！</div>
                : <div style={styles.hint}>點一個答案就會直接送出，越快答對分數越高！</div>
          )}
          {reveal && (
            <div className={gotIt ? 'answer-stamp' : 'battle-shake'} style={{ ...styles.resultBar, ...(gotIt ? styles.resultCorrect : styles.resultWrong) }}>
              {gotIt ? <><Ico n="correct" /> 答對了！<span className="battle-float-up" style={styles.gain}>+{myGain}</span></> : myChoice ? <><Ico n="wrong" /> 答錯了</> : <><Ico n="timer" /> 這題沒有作答</>}
              {me?.rank ? `・目前第 ${me.rank} 名` : ''}
            </div>
          )}
          {reveal && mode === 'team' && battle.teams && <TeamBattleBar teams={battle.teams} />}
          {reveal && <div style={styles.hint}><Ico n="review" /> 一起看答案，等老師{qIndex + 1 < battle.questionCount ? '按下一題' : '公布最終結果'}...</div>}
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: { width: '100%', maxWidth: '760px', margin: '0 auto', padding: '16px 16px 48px', fontFamily: 'var(--app-font)', color: '#4a4a4a' },
  card: { padding: 'clamp(16px, 4vw, 30px)', textAlign: 'center', backgroundColor: '#f2efeb' },
  title: { fontSize: 'clamp(1.6rem, 6vw, 2.2rem)', borderBottom: '4px dashed #4a4a4a', paddingBottom: '12px', margin: '0 0 20px' },
  lead: { fontSize: '1.25rem', lineHeight: 1.6, margin: '0 0 20px' },
  waitBox: { padding: '14px', fontSize: '1.25rem', fontWeight: 'bold' },
  teamBanner: { padding: '14px', marginBottom: '20px', border: '4px solid #4a4a4a', color: '#fff', fontSize: '1.6rem', fontWeight: 'bold', textShadow: '1px 0 #4a4a4a, -1px 0 #4a4a4a, 0 1px #4a4a4a, 0 -1px #4a4a4a' },
  teamPill: { padding: '4px 10px', color: '#fff', fontWeight: 'bold', border: '3px solid #4a4a4a', textShadow: '1px 0 #4a4a4a, -1px 0 #4a4a4a, 0 1px #4a4a4a, 0 -1px #4a4a4a' },
  meCard: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', marginBottom: '16px' },
  meName: { fontSize: '1.4rem', fontWeight: 'bold' },
  lobbyGrid: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', margin: '16px 0' },
  lobbyTile: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', width: '64px' },
  lobbyName: { fontSize: '0.85rem', fontWeight: 'bold', wordBreak: 'break-all' },
  timerUrgent: { backgroundColor: '#b97a7a', color: '#fff' },
  gain: { display: 'inline-block', margin: '0 6px', fontSize: '1.6rem' },
  actionBtn: { padding: '14px', fontSize: 'clamp(1.2rem, 4.5vw, 1.5rem)', width: '100%', minHeight: '56px' },

  playHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', marginBottom: '12px' },
  roundLabel: { fontSize: '1.2rem', fontWeight: 'bold' },
  timer: { padding: '4px 14px', fontSize: '1.5rem', fontVariantNumeric: 'tabular-nums' },
  qBox: { padding: 'clamp(16px, 4vw, 30px)', backgroundColor: '#fff', border: '6px solid #4a4a4a', marginBottom: '20px', textAlign: 'left' },
  qImage: { maxWidth: '100%', maxHeight: '300px', marginBottom: '15px', border: '3px dashed #9ea3a3' },
  qText: { fontSize: 'clamp(1.35rem, 5vw, 1.8rem)', fontWeight: 'bold', lineHeight: '1.45' },
  optionsGrid: { display: 'flex', flexDirection: 'column', gap: '14px' },
  optBtn: { padding: '14px 16px', minHeight: '60px', fontSize: 'clamp(1.15rem, 4.2vw, 1.5rem)', textAlign: 'left', lineHeight: '1.35', display: 'flex', alignItems: 'center', gap: '14px' },
  optCorrect: { backgroundColor: '#d6b75a', color: '#4a4a4a' },
  optWrong: { backgroundColor: '#fff', borderStyle: 'dashed' },
  optLetter: { flexShrink: 0, width: '36px', height: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4a4a4a', color: '#f2efeb', fontSize: '1.1rem' },
  statusBar: { position: 'sticky', bottom: 0, display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '20px', padding: '12px 0 calc(12px + env(safe-area-inset-bottom))', backgroundColor: '#f2efeb' },
  resultBar: { minHeight: '56px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px', fontSize: '1.3rem', fontWeight: 'bold', border: '4px solid #4a4a4a' },
  resultCorrect: { backgroundColor: '#d6b75a' },
  resultWrong: { backgroundColor: '#fff', borderStyle: 'dashed' },
  hint: { fontSize: '1.1rem', color: '#7f8c8d' },
  error: { padding: '10px', border: '3px solid #b97a7a', backgroundColor: '#fff', color: '#b97a7a', fontWeight: 'bold' },
};

export default BattlePlayer;
