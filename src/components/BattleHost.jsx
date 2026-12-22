import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import TitleText from './TitleText';
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, onSnapshot, query, where, writeBatch, serverTimestamp, increment } from 'firebase/firestore';
import { db } from '../firebase';
import { logInBatch } from '../utils/activityLog';
import { shuffleQuestion } from '../utils/shuffleQuestion';
import {
  BATTLE_ACTIVE_STATUSES, ANSWER_GRACE_MS, TIME_LIMIT_CHOICES, QUESTION_COUNT_CHOICES,
  TEAM_LABELS, TEAM_COLORS, isEligibleForBattle, splitTeams, pickTeamForLatecomer, rankPlayers,
  teamAverages, winningTeam, scoreQuestion, topWrongQuestions, filterQuestionsForBattle, avatarOf, calcBattleRewards,
} from '../utils/battle';
import BattleResults from './BattleResults';
import { BattleAvatar, TeamBattleBar, Confetti, SoundToggle, Ico } from './BattleVisuals';
import { playSound } from '../utils/battleSound';
import PixelIcon from './PixelIcon';

const GROUP_LABELS = { zhong: '五年忠班', others: '其他使用者', all: '全部' };
const tsToMs = (ts) => (ts && typeof ts.toMillis === 'function' ? ts.toMillis() : null);

// 🌟 每個老師分頁一組主控代號：同一場對抗只讓一個分頁推進題目，避免兩台電腦同時出題
const HOST_SESSION_ID = Math.random().toString(36).slice(2);

// =========================================================================
// 🌟 搶答對抗：老師端（開房、分隊、出題計時、計分、結算）
// 老師這個分頁就是遊戲主機，題目推進與計分都在這裡做，學生只負責送出答案
// =========================================================================
const BattleHost = ({ students, absentIds, groupFilter }) => {
  // --- 開房設定 ---
  const [questionBank, setQuestionBank] = useState([]);
  const [bankLoading, setBankLoading] = useState(true);
  const [mode, setMode] = useState('solo');
  const [subject, setSubject] = useState('');
  const [unit, setUnit] = useState('ALL');
  const [timeLimit, setTimeLimit] = useState(20);
  const [questionCount, setQuestionCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // --- 進行中的房間 ---
  const [game, setGame] = useState(null); // { id, ...battle 文件 }
  const [playersState, setPlayersState] = useState({ gameId: null, list: [] });
  const [answersState, setAnswersState] = useState({ key: null, count: 0 });
  const [now, setNow] = useState(() => Date.now());
  // 這台電腦「第一次看到這一題」的本機時間：倒數只用本機時鐘量經過幾秒，
  // 不拿伺服器時間跟本機時鐘相減（教室電腦時鐘若快了 N 秒，每題就會被偷走 N 秒）
  const [questionSeen, setQuestionSeen] = useState({ key: null, localMs: null });
  const seenKeyRef = useRef(null);
  const deckRef = useRef(null); // { deck, stats }
  const revealingRef = useRef(-1);
  const advancingRef = useRef(-1);
  const endingRef = useRef(false); // 結算（含發金幣）只做一次，避免連按兩次發兩次錢
  const assigningRef = useRef(new Set());

  const gameId = game?.id;
  const isHost = game?.hostSession === HOST_SESSION_ID;

  // 讀題庫（開房選科目／單元用）
  useEffect(() => {
    getDocs(collection(db, 'questions'))
      .then((snap) => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setQuestionBank(list);
        const subjects = [...new Set(list.map(q => q.subject || '未分類'))];
        setSubject(prev => prev || subjects[0] || '');
      })
      .catch((e) => { console.error('讀取題庫失敗', e); setError('題庫讀取失敗，請重新整理再試一次。'); })
      .finally(() => setBankLoading(false));
  }, []);

  // 監看進行中的房間（老師重新整理或換電腦也能接回來）
  useEffect(() => {
    const q = query(collection(db, 'battles'), where('status', 'in', BATTLE_ACTIVE_STATUSES));
    return onSnapshot(q, (snap) => {
      const games = snap.docs
        .map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
        .sort((a, b) => (tsToMs(b.createdAt) || 0) - (tsToMs(a.createdAt) || 0));
      const latest = games[0] || null;
      if (latest?.status === 'question') {
        const key = `${latest.id}_${latest.qIndex}`;
        if (seenKeyRef.current !== key) {
          seenKeyRef.current = key;
          const seenAt = Date.now();
          setQuestionSeen({ key, localMs: seenAt });
          setNow(seenAt); // 時鐘只在出題中才走，先對齊一次，倒數第一格才不會跳出怪數字
        }
      }
      setGame(latest);
    }, (e) => { console.error('讀取對抗房間失敗', e); setError('讀取對抗房間失敗，請確認 Firestore 規則已更新。'); });
  }, []);

  // 玩家名單（記住是哪一場的名單，換場時不會短暫顯示上一場的人）
  useEffect(() => {
    if (!gameId) return undefined;
    return onSnapshot(collection(db, 'battles', gameId, 'players'), (snap) => {
      setPlayersState({ gameId, list: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
    });
  }, [gameId]);
  const players = useMemo(() => (playersState.gameId === gameId ? playersState.list : []), [playersState, gameId]);

  // 整副題目（含正解）只存在老師才能讀的 secret 文件；換場時一併清掉上一場的進度記號
  useEffect(() => {
    deckRef.current = null;
    revealingRef.current = -1;
    advancingRef.current = -1;
    endingRef.current = false;
    assigningRef.current = new Set();
    if (!gameId) return;
    getDoc(doc(db, 'battles', gameId, 'secret', 'deck')).then((snap) => {
      if (snap.exists()) deckRef.current = { deck: snap.data().deck || [], stats: snap.data().stats || [] };
    });
  }, [gameId]);

  // 目前這題已作答人數
  const status = game?.status;
  const qIndex = game?.qIndex ?? -1;
  const answersKey = `${gameId}_${qIndex}`;
  useEffect(() => {
    if (!gameId || status !== 'question') return undefined;
    const q = query(collection(db, 'battles', gameId, 'answers'), where('qIndex', '==', qIndex));
    return onSnapshot(q, (snap) => setAnswersState({ key: `${gameId}_${qIndex}`, count: snap.size }));
  }, [gameId, status, qIndex]);
  const answerCount = answersState.key === answersKey ? answersState.count : 0;

  // 出題與公布答案期間每 250ms 更新一次時鐘
  useEffect(() => {
    if (status !== 'question' && status !== 'reveal') return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [status]);

  // 新進場的人：補上目前穿戴的頭像（學生自己只能寫名字，造型由老師端從學生資料帶入）；
  // 團體組另外把還沒有隊伍的人（含遲到）補進人少的那隊
  useEffect(() => {
    // 學生名單還沒載入時先不寫，免得頭像被寫成預設小狗
    if (!isHost || !gameId || status === 'ended' || students.length === 0) return;
    const isTeam = game?.mode === 'team';
    const pending = players.filter(p => (!p.avatar || (isTeam && !p.team)) && !assigningRef.current.has(p.id));
    if (pending.length === 0) return;
    const batch = writeBatch(db);
    const working = players.filter(p => p.team);
    pending.forEach((p) => {
      const updates = {};
      if (!p.avatar) updates.avatar = avatarOf(students.find(st => st.id === p.id));
      if (isTeam && !p.team) {
        updates.team = pickTeamForLatecomer(working);
        working.push({ ...p, team: updates.team });
      }
      assigningRef.current.add(p.id);
      batch.update(doc(db, 'battles', gameId, 'players', p.id), updates);
    });
    batch.commit().catch(e => console.error('分隊／頭像寫入失敗', e));
  }, [isHost, game?.mode, status, players, gameId, students]);

  // --- 遊戲流程 ---
  const loadDeck = useCallback(async () => {
    if (deckRef.current) return deckRef.current;
    const snap = await getDoc(doc(db, 'battles', gameId, 'secret', 'deck'));
    deckRef.current = { deck: snap.data()?.deck || [], stats: snap.data()?.stats || [] };
    return deckRef.current;
  }, [gameId]);

  const startQuestion = useCallback(async (index) => {
    const { deck } = await loadDeck();
    const q = deck[index];
    if (!q) return;
    let imageUrl = null;
    if (q.hasImage) {
      const qSnap = await getDoc(doc(db, 'questions', q.questionId));
      imageUrl = qSnap.data()?.imageUrl || null;
    }
    await updateDoc(doc(db, 'battles', gameId), {
      status: 'question',
      qIndex: index,
      current: { questionId: q.questionId, content: q.content, options: q.options, imageUrl, subject: q.subject, unit: q.unit },
      questionStartedAt: serverTimestamp(),
      reveal: null,
    });
  }, [gameId, loadDeck]);

  const revealQuestion = useCallback(async (index) => {
    if (revealingRef.current === index) return;
    revealingRef.current = index;
    try {
      const { deck, stats } = await loadDeck();
      const q = deck[index];
      const answersSnap = await getDocs(query(collection(db, 'battles', gameId, 'answers'), where('qIndex', '==', index)));
      const answers = answersSnap.docs.map(d => ({ uid: d.data().uid, choice: d.data().choice, answeredAtMs: tsToMs(d.data().answeredAt) }));
      const result = scoreQuestion({ answers, correct: q.correct, startedAtMs: tsToMs(game.questionStartedAt), timeLimitSec: game.timeLimit });

      const playersSnap = await getDocs(collection(db, 'battles', gameId, 'players'));
      const updated = playersSnap.docs.map((d) => {
        const p = { id: d.id, ...d.data() };
        const gain = result.gains[p.id];
        return { ...p, score: (p.score || 0) + (gain?.points || 0), lastGain: gain?.points || 0, lastCorrect: !!gain?.isCorrect, lastAnswered: !!gain };
      });
      const ranked = rankPlayers(updated);
      const correctText = q.options[q.correct] || '';

      const newStats = [...stats];
      newStats[index] = {
        questionId: q.questionId, content: q.content, correctText, hasImage: !!q.hasImage,
        total: ranked.length, wrong: ranked.length - result.correctCount,
      };
      deckRef.current = { deck, stats: newStats };

      const batch = writeBatch(db);
      ranked.forEach((p) => {
        batch.update(doc(db, 'battles', gameId, 'players', p.id), {
          score: p.score, rank: p.rank, lastGain: p.lastGain, lastCorrect: p.lastCorrect, lastAnswered: p.lastAnswered, lastQIndex: index,
        });
      });
      batch.update(doc(db, 'battles', gameId, 'secret', 'deck'), { stats: newStats });
      batch.update(doc(db, 'battles', gameId), {
        status: 'reveal',
        reveal: { qIndex: index, correct: q.correct, correctText, optionCounts: result.optionCounts, correctCount: result.correctCount, answeredCount: result.answeredCount, playerCount: ranked.length },
        leaders: ranked.slice(0, 5).map(p => ({ uid: p.id, name: p.name || '未命名', score: p.score, rank: p.rank, team: p.team || null, avatar: p.avatar || null })),
        teams: game.mode === 'team' ? teamAverages(ranked) : null,
      });
      await batch.commit();
    } catch (e) {
      console.error('公布答案失敗', e);
      revealingRef.current = -1; // 失敗就讓下一次計時再試
    }
  }, [gameId, game, loadDeck]);

  const endGame = useCallback(async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    try {
      // 另一台電腦已經結算過就不要再發一次金幣
      const battleSnap = await getDoc(doc(db, 'battles', gameId));
      if (battleSnap.data()?.status === 'ended') return;
      const { stats } = await loadDeck();
      const playersSnap = await getDocs(collection(db, 'battles', gameId, 'players'));
      const ranked = rankPlayers(playersSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      const teams = game.mode === 'team' ? teamAverages(ranked) : null;
      const winner = teams ? winningTeam(teams) : null;
      const rewards = calcBattleRewards({ mode: game.mode, ranked, winner });
      const studentIds = new Set(students.map(st => st.id));
      let paidCount = 0;
      let paidTotal = 0;
      const batch = writeBatch(db);
      ranked.forEach((p) => {
        const reward = rewards[p.id];
        batch.update(doc(db, 'battles', gameId, 'players', p.id), { rank: p.rank, score: p.score, reward });
        // 💰 金幣直接加進學生帳戶（用 increment 只加不覆蓋，不會蓋掉學生同時間在商城的花費）
        if (studentIds.has(p.id) && reward.total > 0) {
          batch.update(doc(db, 'users', p.id), { coins: increment(reward.total) });
          logInBatch(batch, { uid: p.id, email: students.find(st => st.id === p.id)?.email, type: 'coins', delta: reward.total, reason: `搶答對抗獎勵（第 ${p.rank} 名）` });
          paidCount += 1;
          paidTotal += reward.total;
        }
      });
      batch.update(doc(db, 'battles', gameId), {
        status: 'ended',
        endedAt: serverTimestamp(),
        results: {
          mode: game.mode,
          playerCount: ranked.length,
          top5: ranked.slice(0, 5).map(p => ({ uid: p.id, name: p.name || '未命名', score: p.score, rank: p.rank, team: p.team || null, avatar: p.avatar || null, reward: rewards[p.id].total })),
          teams,
          winner,
          rewards: { paidCount, paidTotal },
          wrongTop5: topWrongQuestions(stats.filter(Boolean)),
        },
      });
      await batch.commit();
    } catch (e) {
      console.error('結算失敗', e);
      endingRef.current = false;
      setError('結算失敗，請再按一次「結束對抗」。');
    }
  }, [gameId, game, loadDeck, students]);

  // 出題中：時間到（含網路寬限）或全員作答完，就公布答案
  const seenMs = questionSeen.key === `${gameId}_${qIndex}` ? questionSeen.localMs : null;
  const deadlineMs = seenMs != null && game ? seenMs + game.timeLimit * 1000 : null;
  useEffect(() => {
    if (!isHost || status !== 'question' || deadlineMs == null) return;
    const allAnswered = players.length > 0 && answerCount >= players.length;
    if (allAnswered || now >= deadlineMs + ANSWER_GRACE_MS) revealQuestion(qIndex);
  }, [isHost, status, deadlineMs, now, answerCount, players.length, qIndex, revealQuestion]);

  // 🔊 投影幕音效：有人進場、出題、最後 5 秒滴答、時間到、公布答案、結算
  const remaining = status === 'question' && deadlineMs != null ? Math.max(0, Math.ceil((deadlineMs - now) / 1000)) : null;
  const allAnsweredNow = players.length > 0 && answerCount >= players.length;
  useEffect(() => { if (status === 'lobby' && players.length > 0) playSound('join'); }, [status, players.length]);
  useEffect(() => { if (status === 'question') playSound(qIndex === 0 ? 'start' : 'question'); }, [status, qIndex]);
  useEffect(() => {
    if (remaining == null || allAnsweredNow) return;
    if (remaining === 0) playSound('timeUp');
    else if (remaining <= 5) playSound('tick');
  }, [remaining, allAnsweredNow]);
  useEffect(() => { if (status === 'reveal') playSound('reveal'); }, [status, qIndex]);
  useEffect(() => { if (status === 'ended') playSound('fanfare'); }, [status, gameId]);

  // 公布答案後停在這一題讓老師檢討，老師按「下一題」才繼續；最後一題按下去就結算
  const goNext = () => {
    if (!isHost || status !== 'reveal' || advancingRef.current === qIndex) return;
    advancingRef.current = qIndex;
    const next = qIndex + 1 < game.questionCount ? startQuestion(qIndex + 1) : endGame();
    next.catch((e) => { console.error('換題失敗', e); advancingRef.current = -1; });
  };

  // --- 老師的按鈕 ---
  const subjects = useMemo(() => [...new Set(questionBank.map(q => q.subject || '未分類'))], [questionBank]);
  const units = useMemo(() => [...new Set(questionBank.filter(q => (q.subject || '未分類') === subject).map(q => q.unit || '未分類'))], [questionBank, subject]);
  const availableCount = useMemo(() => filterQuestionsForBattle(questionBank, subject, unit).length, [questionBank, subject, unit]);
  const excludedIds = useMemo(() => [...absentIds], [absentIds]);
  // 開房前依後台目前的群組預覽；開房後以房間存下的對象為準（老師離開再回來、群組被切換也不會變）
  const expectedPlayers = useMemo(() => {
    const target = game ? { group: game.group, excludedIds: game.excludedIds || [] } : { group: groupFilter, excludedIds };
    return students.filter(s => isEligibleForBattle(target, s.id, s.email));
  }, [students, game, groupFilter, excludedIds]);

  const createGame = async () => {
    setError(null);
    const pool = filterQuestionsForBattle(questionBank, subject, unit);
    if (pool.length === 0) { setError('這個單元沒有題目，請換一個單元。'); return; }
    setBusy(true);
    try {
      const deck = [...pool].sort(() => Math.random() - 0.5).slice(0, questionCount).map(shuffleQuestion).map(q => ({
        questionId: q.id, content: q.content || '', options: q.options, correct: q.correct_answer,
        subject: q.subject || subject, unit: q.unit || '未分類', hasImage: !!q.imageUrl,
      }));
      const gameRef = doc(collection(db, 'battles'));
      await setDoc(doc(db, 'battles', gameRef.id, 'secret', 'deck'), { deck, stats: [] });
      await setDoc(gameRef, {
        status: 'lobby', mode, subject, unit, timeLimit, questionCount: deck.length,
        group: groupFilter, excludedIds, hostSession: HOST_SESSION_ID,
        createdAt: serverTimestamp(), qIndex: -1, current: null, reveal: null, results: null, leaders: [], teams: null,
      });
    } catch (e) {
      console.error('開房失敗', e);
      setError('開房失敗，請確認 Firestore 規則已更新。');
    }
    setBusy(false);
  };

  const reshuffleTeams = async () => {
    const teams = splitTeams(players.map(p => p.id));
    const batch = writeBatch(db);
    Object.entries(teams).forEach(([id, team]) => batch.update(doc(db, 'battles', gameId, 'players', id), { team }));
    await batch.commit();
  };

  const startBattle = async () => {
    setBusy(true);
    await startQuestion(0).catch(e => { console.error('開始失敗', e); setError('開始失敗，請再按一次。'); });
    setBusy(false);
  };

  const closeRoom = async () => {
    await updateDoc(doc(db, 'battles', gameId), { status: 'closed' });
  };

  const takeOverHost = () => updateDoc(doc(db, 'battles', gameId), { hostSession: HOST_SESSION_ID });

  // =========================================================================
  // 畫面
  // =========================================================================
  if (!game) {
    return (
      <div className="pixel-card" style={styles.card}>
        <h3 style={styles.title}><Ico n="battle" /> <TitleText text="開一場搶答對抗" /></h3>
        {bankLoading ? <p><PixelIcon e="⏳" /> 讀取題庫中...</p> : (
          <div style={styles.form}>
            <Field label="模式">
              <div style={styles.choiceRow}>
                <Choice active={mode === 'solo'} onClick={() => setMode('solo')}><Ico n="solo" /> <TitleText text="個人組" /></Choice>
                <Choice active={mode === 'team'} onClick={() => setMode('team')}><Ico n="red" /><Ico n="blue" /> <TitleText text="團體組（紅藍對抗）" /></Choice>
              </div>
            </Field>
            <Field label="科目">
              <select className="pixel-select" value={subject} onChange={(e) => { setSubject(e.target.value); setUnit('ALL'); }}>
                {subjects.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="單元">
              <select className="pixel-select" value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="ALL">全部單元混合</option>
                {units.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="每題秒數">
              <div style={styles.choiceRow}>
                {TIME_LIMIT_CHOICES.map(s => <Choice key={s} active={timeLimit === s} onClick={() => setTimeLimit(s)}><TitleText text={`${s} 秒`} /></Choice>)}
              </div>
            </Field>
            <Field label="題數">
              <div style={styles.choiceRow}>
                {QUESTION_COUNT_CHOICES.map(n => <Choice key={n} active={questionCount === n} onClick={() => setQuestionCount(n)}><TitleText text={`${n} 題`} /></Choice>)}
              </div>
              <p style={styles.hint}>
                這個單元共有 {availableCount} 題{availableCount < questionCount && availableCount > 0 ? `，不足 ${questionCount} 題會全部用上` : ''}。
              </p>
            </Field>
            <div className="pixel-box" style={styles.notice}>
              <PixelIcon e="👥" /> 參加對象：<strong>{GROUP_LABELS[groupFilter]}</strong>，共 {expectedPlayers.length} 人
              {absentIds.size > 0 && `（已排除今日缺席生）`}。要換群組，請到「班級經營」切換。<br />
              <PixelIcon e="⚠️" /> 開房後，這些學生的畫面會<strong>立刻跳進對抗</strong>，正在做的測驗會作廢。
            </div>
            {error && <div role="alert" style={styles.error}>{error}</div>}
            <button className="pixel-btn btn-blue" style={styles.bigBtn} onClick={createGame} disabled={busy || availableCount === 0}>
              {busy ? <TitleText text="開房中..." /> : <><Ico n="lobby" /> <TitleText text="開房，讓學生進場" /></>}
            </button>
          </div>
        )}
      </div>
    );
  }

  const header = (
    <div style={styles.headerRow}>
      <SoundToggle />
      <span className="pixel-tag">{game.mode === 'team' ? <><Ico n="red" /><Ico n="blue" /> 團體組</> : <><Ico n="solo" /> 個人組</>}・{game.subject}{game.unit !== 'ALL' ? `－${game.unit}` : ''}・每題 {game.timeLimit} 秒・對象：{GROUP_LABELS[game.group] || '全部'}</span>
      {status !== 'ended' && (
        <button className="pixel-btn btn-red" style={styles.smallBtn} onClick={() => {
          if (status === 'lobby') { if (window.confirm('確定取消這個房間？學生會回到主頁。')) closeRoom(); }
          else if (window.confirm('確定現在就結束對抗並結算？')) endGame();
        }}>
          {status === 'lobby' ? <TitleText text="取消房間" /> : <><PixelIcon e="⏹" /> <TitleText text="提前結束" /></>}
        </button>
      )}
    </div>
  );

  const hostWarning = !isHost && status !== 'ended' && (
    <div className="pixel-box" style={styles.notice}>
      <PixelIcon e="⚠️" /> 這場對抗由另一個老師視窗主控，這裡只能觀看。
      <button className="pixel-btn btn-yellow" style={{ ...styles.smallBtn, marginLeft: '10px' }} onClick={takeOverHost}><TitleText text="改由這裡主控" /></button>
    </div>
  );

  if (status === 'lobby') {
    const joinedIds = new Set(players.map(p => p.id));
    const missing = expectedPlayers.filter(s => !joinedIds.has(s.id));
    return (
      <div className="pixel-card" style={styles.card}>
        {header}
        {hostWarning}
        <h3 style={styles.title}><Ico n="lobby" /> <TitleText text="等待室" />：已進場 {players.length} 人</h3>
        {game.mode === 'team' ? (
          <div style={styles.teamColumns}>
            {['red', 'blue'].map(team => (
              <div key={team} style={{ ...styles.teamColumn, borderColor: TEAM_COLORS[team] }}>
                <div style={{ ...styles.teamHead, backgroundColor: TEAM_COLORS[team] }}>{TEAM_LABELS[team]}（{players.filter(p => p.team === team).length}）</div>
                <div style={styles.tileWrap}>
                  {players.filter(p => p.team === team).map(p => <PlayerTile key={p.id} player={p} />)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={styles.tileWrap}>{players.map(p => <PlayerTile key={p.id} player={p} />)}</div>
        )}
        {missing.length > 0 && (
          <p style={styles.hint}>還沒進場：{missing.map(s => s.name || s.displayName || '未命名').join('、')}（學生登入後就會自動跳進來）</p>
        )}
        {error && <div role="alert" style={styles.error}>{error}</div>}
        <div style={styles.choiceRow}>
          {game.mode === 'team' && (
            <button className="pixel-btn btn-yellow" style={styles.midBtn} onClick={reshuffleTeams} disabled={!isHost || players.length < 2}><PixelIcon e="🎲" /> <TitleText text="重抽隊伍" /></button>
          )}
          <button className="pixel-btn btn-blue" style={{ ...styles.midBtn, flex: 1 }} onClick={startBattle} disabled={!isHost || busy || players.length === 0}>
            {players.length === 0 ? <TitleText text="等學生進場..." /> : <>▶️ <TitleText text="開始對抗" />（{game.questionCount} 題）</>}
          </button>
        </div>
      </div>
    );
  }

  if (status === 'question' || status === 'reveal') {
    const current = game.current || {};
    const reveal = status === 'reveal' ? game.reveal : null;
    const shownRemaining = remaining ?? game.timeLimit;
    return (
      <div className="pixel-card" style={styles.card}>
        {header}
        {hostWarning}
        <div style={styles.playHead}>
          <span style={styles.qCounter}>第 {qIndex + 1} / {game.questionCount} 題</span>
          {status === 'question'
            ? <span key={shownRemaining <= 5 ? shownRemaining : 'calm'} className={`pixel-badge ${shownRemaining <= 5 ? 'battle-pulse' : ''}`} style={{ ...styles.timer, ...(shownRemaining <= 5 ? styles.timerUrgent : null) }}><Ico n="timer" /> {shownRemaining}</span>
            : <span style={styles.hint}><Ico n="review" /> 檢討時間，準備好再按下方按鈕</span>}
        </div>
        {game.mode === 'team' && (
          <div style={{ marginBottom: '16px' }}><TeamBattleBar teams={teamAverages(players)} large /></div>
        )}
        <div key={`q-${qIndex}`} className="battle-pop" style={styles.qBox}>
          {current.imageUrl && <img src={current.imageUrl} alt="題目附圖" style={styles.qImage} />}
          <div style={styles.qText}>{current.content}</div>
        </div>
        <div style={styles.optionGrid}>
          {['A', 'B', 'C', 'D'].filter(opt => current.options?.[opt]).map(opt => {
            const isCorrect = reveal && reveal.correct === opt;
            return (
              <div key={`${qIndex}-${opt}`} className={isCorrect ? 'battle-correct' : 'battle-option-in'} style={{ ...styles.option, ...(isCorrect ? styles.optionCorrect : null), ...(reveal && !isCorrect ? styles.optionDim : null) }}>
                <span style={styles.optLetter}>{opt}</span>
                <span style={{ flex: 1 }}>{current.options[opt]}</span>
                {reveal && <span style={styles.optCount}>{reveal.optionCounts?.[opt] || 0} 人</span>}
              </div>
            );
          })}
        </div>
        {status === 'question' ? (
          <div style={styles.choiceRow}>
            <span style={styles.answered}>已作答 {answerCount} / {players.length} 人</span>
            <button className="pixel-btn btn-yellow" style={styles.midBtn} onClick={() => revealQuestion(qIndex)} disabled={!isHost}><PixelIcon e="⏭" /> <TitleText text="提前公布答案" /></button>
          </div>
        ) : (
          <div style={styles.revealRow}>
            <div style={styles.answered}><Ico n="correct" /> 答對 {reveal?.correctCount || 0} / {reveal?.playerCount || 0} 人</div>
            <ol style={styles.leaderList}>
              {(game.leaders || []).map((p, idx) => (
                <li key={p.uid} className="battle-rise" style={{ ...styles.leaderItem, animationDelay: `${idx * 80}ms` }}>
                  <span style={styles.leaderRank}>{p.rank}</span>
                  <BattleAvatar avatar={p.avatar} size={40} />
                  <span style={{ flex: 1 }}>{p.name}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{p.score} 分</span>
                </li>
              ))}
            </ol>
            <button className="pixel-btn btn-blue" style={styles.bigBtn} onClick={goNext} disabled={!isHost}>
              {qIndex + 1 < game.questionCount ? <>▶️ <TitleText text="下一題" />（第 {qIndex + 2} 題）</> : <><Ico n="finish" /> <TitleText text="公布最終結果" /></>}
            </button>
          </div>
        )}
      </div>
    );
  }

  // 結算
  return (
    <div className="pixel-card" style={styles.card}>
      {header}
      <h3 style={styles.title}><Ico n="finish" /> <TitleText text="對抗結束！" /></h3>
      <Confetti burstKey={gameId} amount={200} />
      <BattleResults results={game.results} />
      <button className="pixel-btn btn-blue" style={{ ...styles.bigBtn, marginTop: '24px' }} onClick={closeRoom}><Ico n="lobby" /> <TitleText text="關閉房間，學生回主頁" /></button>
    </div>
  );
};

// 等待室裡的學生：頭像 + 名字，進場時彈一下
const PlayerTile = ({ player }) => (
  <div className="battle-pop" style={styles.playerTile}>
    <BattleAvatar avatar={player.avatar} size={64} />
    <span style={styles.playerName}>{player.name}</span>
  </div>
);

const Field = ({ label, children }) => (
  <div style={styles.field}>
    <div style={styles.label}><TitleText text={label} /></div>
    {children}
  </div>
);

const Choice = ({ active, onClick, children }) => (
  <button type="button" className={`pixel-btn ${active ? 'btn-yellow' : 'btn-gray'}`} style={{ ...styles.midBtn, color: active ? '#4a4a4a' : undefined }} aria-pressed={active} onClick={onClick}>
    {children}
  </button>
);

const styles = {
  card: { padding: 'clamp(16px, 3vw, 30px)', backgroundColor: '#fdf6e3', color: '#4a4a4a' },
  title: { fontSize: '1.8rem', margin: '0 0 20px', borderBottom: '2px dashed #4a4a4a', paddingBottom: '10px' },
  form: { display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '760px' },
  field: { display: 'flex', flexDirection: 'column', gap: '8px' },
  label: { fontSize: '1.2rem', fontWeight: 'bold' },
  choiceRow: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' },
  hint: { margin: 0, color: '#7f8c8d', fontSize: '1rem', lineHeight: 1.5 },
  notice: { padding: '12px 14px', backgroundColor: '#fff', fontSize: '1.1rem', lineHeight: 1.6, marginBottom: '16px' },
  error: { padding: '10px 14px', border: '3px solid #b97a7a', backgroundColor: '#fff', color: '#b97a7a', fontWeight: 'bold', marginBottom: '12px' },
  bigBtn: { width: '100%', minHeight: '60px', fontSize: '1.4rem', padding: '12px' },
  midBtn: { minHeight: '48px', padding: '8px 16px', fontSize: '1.1rem' },
  smallBtn: { minHeight: '40px', padding: '6px 12px', fontSize: '1rem' },
  headerRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' },
  teamColumns: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' },
  teamColumn: { border: '4px solid', backgroundColor: '#fff', minHeight: '120px', display: 'flex', flexDirection: 'column', gap: '6px', paddingBottom: '10px' },
  teamHead: { padding: '8px', color: '#fff', fontWeight: 'bold', fontSize: '1.2rem', textAlign: 'center', textShadow: '1px 0 #4a4a4a, -1px 0 #4a4a4a, 0 1px #4a4a4a, 0 -1px #4a4a4a' },
  tileWrap: { display: 'flex', flexWrap: 'wrap', gap: '10px', padding: '10px', marginBottom: '16px', minHeight: '64px' },
  playerTile: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '88px' },
  playerName: { fontSize: '1rem', fontWeight: 'bold', textAlign: 'center', wordBreak: 'break-all' },
  playHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px' },
  qCounter: { fontSize: '1.4rem', fontWeight: 'bold' },
  timer: { padding: '6px 16px', fontSize: '1.8rem', fontVariantNumeric: 'tabular-nums' },
  qBox: { padding: '20px', backgroundColor: '#fff', border: '6px solid #4a4a4a', marginBottom: '16px' },
  qImage: { maxWidth: '100%', maxHeight: '260px', marginBottom: '12px' },
  qText: { fontSize: '1.8rem', fontWeight: 'bold', lineHeight: 1.45 },
  optionGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px', marginBottom: '16px' },
  option: { display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', backgroundColor: '#fff', border: '4px solid #4a4a4a', fontSize: '1.3rem', fontWeight: 'bold' },
  optionCorrect: { backgroundColor: '#d6b75a' },
  optionDim: { opacity: 0.55 },
  optLetter: { flexShrink: 0, width: '34px', height: '34px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4a4a4a', color: '#f2efeb' },
  optCount: { flexShrink: 0, fontVariantNumeric: 'tabular-nums' },
  answered: { fontSize: '1.3rem', fontWeight: 'bold', marginRight: 'auto' },
  revealRow: { display: 'flex', flexDirection: 'column', gap: '10px' },
  leaderList: { margin: 0, paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' },
  leaderItem: { display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 10px', backgroundColor: '#fff', border: '3px solid #4a4a4a', fontSize: '1.2rem', fontWeight: 'bold' },
  leaderRank: { width: '30px', height: '30px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4a4a4a', color: '#f2efeb', flexShrink: 0 },
  timerUrgent: { backgroundColor: '#b97a7a', color: '#fff' },
};

export default BattleHost;
