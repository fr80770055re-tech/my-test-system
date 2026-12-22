import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, updateDoc, increment } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity } from '../utils/activityLog';
import { VOCAB_LIST } from '../data/vocabdata';
import StrokeOrder from './StrokeOrder';
import ComponentFlower from './ComponentFlower';
import WordChip, { WORD_COLOR } from './WordChip';
import flowerIcon from '../assets/plant_flower_pink_01.png';
import { BADGES, countMastered, updateStats, newlyEarned } from '../utils/badges';
import { todayNumber, shuffle, summarize, mistakeChars, cardTag, pickRound, applyResult, MASTERED_LEVEL } from '../utils/vocabProgress';
import { buildIndexes, makeQuestion, familyView } from '../utils/vocabQuiz';
import { loadDict } from '../utils/dictLoader';
import PixelIcon from './PixelIcon';
import { iconize } from '../utils/iconize';
import MonsterArena from './MonsterArena';
import TitleText from './TitleText';
import GiftBox from './GiftBox';
import { avatarOf } from '../utils/battle';
import { planStages, newFight, fightHit, fightMiss, fightFlee, fightNext, rollGift } from '../utils/monsterBattle';
import { pickMonsters } from '../data/monsters';
import { CRIT_DAMAGE, isCrit, nowMs, updateSpeed } from '../utils/mathFacts';

// 🌟 打怪節奏：答對看完攻擊再出下一題；答錯多停一下，讓孩子看清楚正確答案
const HIT_DELAY = 650;
const MISS_DELAY = 1400;
const NEXT_DELAY = 900;

// 🌟 生字本體改用楷體風格字型（跨平台的 LXGW WenKai TC），筆順字形比一般黑體更貼近課本教學
const KAITI_FONT = '"LXGW WenKai TC", "標楷體", "DFKai-SB", serif';
const KAITI_CSS = 'https://fonts.googleapis.com/css2?family=LXGW+WenKai+TC:wght@300;400&display=swap';

// 🌟 楷體字型只有識字修練場用得到，進來才載入，不拖慢登入頁與學生主頁
function loadKaitiFont() {
  if (document.querySelector(`link[href="${KAITI_CSS}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = KAITI_CSS;
  document.head.appendChild(link);
}

const SOURCE_LABELS = {
  moedict: '教育部《重編國語辭典修訂本》',
  variant: '教育部《重編國語辭典修訂本》',
  crossStrait: '教育部《兩岸常用詞典》',
  unihan: 'Unicode 漢字資料庫（僅讀音）',
  manual: '老師補充',
  mini: '教育部《國語小字典》',
};

// 🌟 例句裡「」框起來的詞一律用造詞綠色標示，和造詞標籤同一套顏色
const renderExample = (text) => text.split(/(「[^」]*」)/).map((part, i) =>
  part.startsWith('「') ? <span key={i} style={{ color: WORD_COLOR, fontWeight: 'bold' }}>{part}</span> : part);

// 🌟 字卡背面：標準筆順動畫、部首筆畫、每個讀音的字義、造詞，以及部件花瓣
const CardBack = ({ char, info }) => {
  if (!info) return null;
  const sources = [...new Set(info.readings.map(r => SOURCE_LABELS[r.defSource === 'mini' ? 'mini' : r.source]).filter(Boolean))];

  return (
    <div style={styles.cardBack}>
      <div style={styles.cardHint}><PixelIcon e="👉" /> 點擊空白處翻回正面</div>

      <div style={styles.backHeader}>
        <StrokeOrder char={char} size={170} fontFamily={KAITI_FONT} />
        <div style={styles.backMeta}>
          {info.radical && <div>部首：<b style={{fontFamily: KAITI_FONT}}>{info.radical}</b></div>}
          {info.strokes && <div>總筆畫：<b>{info.strokes}</b> 畫</div>}
          {info.variantOf && <div style={{color: '#7f8c8d'}}>「{char}」是「<span style={{fontFamily: KAITI_FONT}}>{info.variantOf}</span>」的異體字</div>}
        </div>
      </div>

      <div style={styles.readingsContainer}>
        {info.readings.map((r, i) => (
          <div key={i} style={styles.readingBlock}>
            <span style={styles.zhuyinBadge}>{r.bopomofo}</span>
            {r.defs.length > 0 ? (
              <ol style={styles.defList}>
                {r.defs.slice(0, 3).map((d, j) => (
                  <li key={j} style={styles.defItem}>
                    {d.type && <span style={styles.typeTag}>{d.type}</span>}
                    {d.def}
                    {d.example && <div style={styles.defExample}>{renderExample(d.example)}</div>}
                  </li>
                ))}
              </ol>
            ) : (
              <div style={{...styles.defItem, color: '#95a5a6', marginTop: '8px'}}>（此讀音暫無字義資料）</div>
            )}
          </div>
        ))}
      </div>

      {info.words.length > 0 && (
        <div style={styles.wordsRow}>
          {info.words.slice(0, 8).map(w => <WordChip key={w} word={w} target={char} fontFamily={KAITI_FONT} />)}
        </div>
      )}

      {info.family && (
        <div style={styles.flowerSection}>
          <div style={styles.flowerTitle}>
            <img src={flowerIcon} alt="" style={styles.inlineIcon} />花瓣識字：「{info.family.key}」家族
          </div>
          <div style={styles.flowerHint}>這些字都有「{info.family.key}」，換上不同的部件就變成不同的字</div>
          <ComponentFlower keyChar={info.family.key} keyStrokeCount={info.family.keyStrokeCount} petals={info.family.petals} fontFamily={KAITI_FONT} />
        </div>
      )}

      <div style={styles.sourceNote}>字音字義：{sources.join('、')}｜筆順：教育部《常用國字標準字體筆順》</div>
    </div>
  );
};

const TAG_LABELS = {
  new: { text: '🆕 新字', color: '#6e85b7' },
  review: { text: '🔁 複習', color: '#8ca279' },
  mistake: { text: '📕 錯字', color: '#c0392b' },
};

const LEVELS = {
  easy: { name: '初階修練 (1-1000字)', min: 0, max: 1000 },
  medium: { name: '中階修練 (1001-2500字)', min: 1000, max: 2500 },
  hard: { name: '高階修練 (2501-5021字)', min: 2500, max: VOCAB_LIST.length },
};
const LEVEL_CHARS = Object.fromEntries(
  Object.entries(LEVELS).map(([key, level]) => [key, [...new Set(VOCAB_LIST.slice(level.min, level.max))]]),
);
const MISTAKE_MODE = { name: '錯字本複習', isMistakes: true };
const ROUND_SIZE = 20;

const VocabGame = ({ user, userData, onBack }) => {
  const [gameState, setGameState] = useState('menu');
  const [targetWords, setTargetWords] = useState([]);
  const [dictCache, setDictCache] = useState({});
  const [cardTags, setCardTags] = useState({});

  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // 🌟 打怪：小怪各分到幾個字，答錯的字被帶到最後的王那裡再考一次
  const [fight, setFight] = useState(null);
  const [queue, setQueue] = useState([]);       // 這隻怪還要考的字（第一個就是目前這題）
  const [q, setQ] = useState(null);             // 目前題目
  const [picked, setPicked] = useState(null);   // 剛點的選項：動畫播放中鎖住按鈕、標出對錯
  const [roundSummary, setRoundSummary] = useState(null);
  const battlePlan = useRef(null);              // { stageWords: [[字...]...], toBoss: [答錯的字] }
  const firstTry = useRef({});                  // 每個字第一次作答對不對（記錄學習進度用）
  const firstType = useRef({});                 // 每個字第一次作答的題型（部件花瓣徽章用）
  const timers = useRef([]);
  const levelKeyRef = useRef(null);
  const qStart = useRef(0);                     // 這題什麼時候可以作答（算秒數）
  const speedRef = useRef(null);                // 自己的平均答對速度，比平均快就爆擊
  const critCount = useRef(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [today] = useState(todayNumber);
  const quizContext = useRef(null);

  useEffect(() => { loadKaitiFont(); }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };

  // 🌟 識字進度存在學生自己的 users 文件（vocab 欄位），StudentHome 即時監聽，存完會自動更新
  const progress = useMemo(() => userData.vocab || {}, [userData.vocab]);
  const mistakeList = useMemo(() => mistakeChars(progress), [progress]);
  const earnedBadges = userData.badges || {};

  const startGame = async (levelKey) => {
    const level = levelKey === 'mistakes' ? MISTAKE_MODE : LEVELS[levelKey];
    const now = todayNumber();
    let picked;
    let poolMax;
    if (level.isMistakes) {
      picked = shuffle(mistakeList.slice(0, ROUND_SIZE));
      poolMax = Math.max(LEVELS.easy.max, ...picked.map(c => VOCAB_LIST.indexOf(c) + 1));
    } else {
      picked = pickRound(LEVEL_CHARS[levelKey], progress, now, ROUND_SIZE);
      poolMax = level.max;
    }
    if (picked.length === 0) return alert("錯字本目前是空的，太厲害了！");

    setSelectedLevel(level);
    levelKeyRef.current = levelKey;
    setGameState('loading');

    // 🌟 字典依等級切成小檔，只下載這一局用得到的部分（初階只要前 1000 字）
    let dict;
    let allWords;
    let components;
    try {
      const [loaded, componentModule] = await Promise.all([loadDict(poolMax), import('../data/componentData.json')]);
      dict = loaded.dict;
      allWords = loaded.words;
      components = componentModule.default;
    } catch (error) {
      console.error("字典資料載入失敗", error);
      alert("字卡資料載入失敗，請確認網路連線後再試一次！");
      setGameState('menu');
      return;
    }

    picked = picked.filter(c => dict[c]);
    // 🌟 錯誤選項只從「同級或更簡單」的字挑，避免出現學生沒學過的罕用字
    const idx = buildIndexes(dict, [...new Set(VOCAB_LIST.slice(0, poolMax))], components, allWords);
    quizContext.current = { dict, idx };

    const newCache = {};
    for (const word of picked) {
      const entry = dict[word];
      newCache[word] = {
        bopomofo: [...new Set(entry.readings.map(r => r.bopomofo))].join(' / '),
        readings: entry.readings,
        words: entry.words,
        radical: entry.radical || '',
        strokes: entry.strokes || null,
        variantOf: entry.variantOf || null,
        family: familyView(word, dict, idx),
      };
    }

    setTargetWords(picked);
    setDictCache(newCache);
    setCardTags(Object.fromEntries(picked.map(c => [c, cardTag(progress[c])])));
    setCurrentCardIndex(0);
    setIsFlipped(false);
    setRoundSummary(null);
    setGameState('flashcard');
  };

  const askChar = (c) => {
    const { dict, idx } = quizContext.current;
    return makeQuestion(c, dict, idx);
  };

  // 字卡看完：把這局的字分給幾隻小怪＋一隻王，開打
  const startQuiz = () => {
    timers.current.forEach(clearTimeout);
    const sizes = planStages(targetWords.length);
    const words = shuffle(targetWords);
    let at = 0;
    const stageWords = sizes.map(n => words.slice(at, (at += n)));
    battlePlan.current = { stageWords, toBoss: [] };
    firstTry.current = {};
    firstType.current = {};
    speedRef.current = userData.speed?.vocab || null;
    critCount.current = 0;
    const first = sizes.length === 1 ? shuffle(stageWords[0]) : stageWords[0];
    setFight(newFight(pickMonsters(sizes.length - 1), first.length));
    setQueue(first);
    setQ(askChar(first[0]));
    setPicked(null);
    setGameState('quiz');
  };

  const enterNextStage = (f) => {
    const s = f.stage + 1;
    const isBoss = s === f.monsters.length - 1;
    // 王：自己分到的字，加上前面答錯被帶過來的字
    const words = isBoss ? shuffle([...battlePlan.current.stageWords[s], ...battlePlan.current.toBoss]) : battlePlan.current.stageWords[s];
    setFight(fightNext(f, words.length));
    setQueue(words);
    setQ(askChar(words[0]));
  };

  const handleAnswer = (selected) => {
    if (picked !== null || !fight || fight.status !== 'fight') return;
    const c = q.targetWord;
    const correct = selected === q.answer;
    const ms = nowMs() - qStart.current;
    const crit = correct && isCrit(speedRef.current, ms, 'vocab');
    if (correct) speedRef.current = updateSpeed(speedRef.current, ms);
    if (crit) critCount.current += 1;
    if (firstTry.current[c] === undefined) {
      firstTry.current[c] = correct;
      firstType.current[c] = q.type;
    }
    const isBoss = fight.stage === fight.monsters.length - 1;
    let rest = queue.slice(1);
    if (!correct) {
      if (isBoss) rest = [...rest, c];               // 王關答錯：這個字等一下再考
      else battlePlan.current.toBoss.push(c);         // 小怪關答錯：帶到王那裡
    }
    const next = correct ? fightHit(fight, crit ? CRIT_DAMAGE : 1) : fightMiss(fight);
    setPicked(selected);
    setFight(next);

    later(() => {
      setPicked(null);
      if (next.status === 'lost' || next.status === 'won') {
        later(() => finishGame(next.status === 'won'), next.status === 'won' ? NEXT_DELAY : 300);
        return;
      }
      if (next.status === 'cleared') {
        later(() => enterNextStage(next), NEXT_DELAY - HIT_DELAY + 200);
        return;
      }
      if (rest.length === 0 && next.hp > 0) {
        // 小怪分到的字都考完了，但有字答錯、牠還有血：小怪逃到王那裡
        const fled = fightFlee(next);
        setFight(fled);
        later(() => enterNextStage(fled), NEXT_DELAY);
        return;
      }
      setQueue(rest);
      setQ(askChar(rest[0]));
    }, correct ? HIT_DELAY : MISS_DELAY);
  };

  // 🌟 結算：打倒王才開禮包；不管輸贏，有作答過的字都記錄學習進度（還沒考到的字不記）
  const finishGame = async (won) => {
    setGameState('result');
    setIsSubmitting(true);

    const results = firstTry.current;
    const answered = targetWords.filter(c => results[c] !== undefined);
    const now = todayNumber();
    const score = answered.filter(c => results[c]).length;
    const coins = won ? rollGift() : 0;

    const updates = {};
    const mergedVocab = { ...progress };
    let newChars = 0;
    let newlyMastered = 0;
    let toMistakeBook = 0;
    let rescued = 0;
    for (const c of answered) {
      const before = progress[c];
      const after = applyResult(before, results[c] === true, now);
      updates[`vocab.${c}`] = after;
      mergedVocab[c] = after;
      if (!before) newChars++;
      if (after.b >= MASTERED_LEVEL && (!before || before.b < MASTERED_LEVEL)) newlyMastered++;
      if (after.b === 0) toMistakeBook++;
      if (before?.b === 0 && after.b > 0) rescued++;
    }

    // 🌟 徽章：更新累計數據後檢查有沒有新達成的成就，達成就加發金幣
    const flowerCorrect = answered.filter(c => firstType.current[c] === 'flower' && results[c]).length;
    const stats = updateStats(userData.stats, {
      perfect: won && score === targetWords.length,
      hard: selectedLevel === LEVELS.hard,
      flowerCorrect,
      rescued,
    }, now);
    const earned = newlyEarned(userData.badges || {}, stats, countMastered(mergedVocab));
    const bonus = earned.reduce((sum, b) => sum + b.reward, 0);
    earned.forEach(b => { updates[`badges.${b.id}`] = now; });

    setRoundSummary({ won, crits: critCount.current, score, answered: answered.length, coins, newChars, newlyMastered, toMistakeBook, earned, bonus });

    try {
      const gained = coins + bonus;
      await updateDoc(doc(db, "users", user.uid), {
        ...(gained > 0 ? { coins: increment(gained) } : {}),
        ...(speedRef.current ? { 'speed.vocab': speedRef.current } : {}),
        stats, ...updates,
      });
      if (coins > 0) logActivity({ uid: user.uid, email: user.email, type: 'coins', delta: coins, reason: '識字修練場禮包' });
      if (bonus > 0) logActivity({ uid: user.uid, email: user.email, type: 'coins', delta: bonus, reason: `識字徽章：${earned.map(b => b.name).join('、')}` });
    } catch (error) {
      console.error("識字進度儲存失敗", error);
      alert("進度儲存失敗，請確認網路連線！");
    }
    setIsSubmitting(false);
  };

  // 題目出現、可以作答時開始計時
  useEffect(() => {
    if (fight?.status === 'fight' && q) qStart.current = nowMs();
  }, [q, fight?.status]);

  const monster = fight?.monsters[fight.stage];
  const banner = !fight ? null
    : fight.status === 'won' ? `打倒${monster.name}了！`
    : fight.status === 'lost' ? '勇者倒下了…'
    : fight.status === 'cleared' && fight.fx === 'flee' ? `${monster.name}逃到王那裡去了！`
    : fight.status === 'cleared' ? `打倒${monster.name}！`
    : fight.fx === 'enter' && monster.boss && fight.stage > 0 ? `${monster.name}出現了！`
    : null;
  const optionStyle = (opt, base) => {
    if (picked === null) return base;
    if (opt === q.answer) return { ...base, ...styles.optionRight };
    if (opt === picked) return { ...base, ...styles.optionWrong };
    return { ...base, opacity: 0.5 };
  };

  return (
    <div style={styles.container}>
      {/* 1. 選單 */}
      {gameState === 'menu' && (
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}><PixelIcon e="📖" /> 識字修練場</h2>
          <p style={styles.desc}>每局 {ROUND_SIZE} 字：先看字卡記一記，再去打怪！答對就攻擊，比平常答得快還會打出爆擊！答錯會被打掉一顆愛心；答錯的字會被帶到最後的王那裡再考一次。打倒王就能開禮包（1～30 金幣）！</p>
          <div style={styles.btnGroup}>
            {Object.entries(LEVELS).map(([key, level]) => {
              const s = summarize(progress, LEVEL_CHARS[key], today);
              return (
                <button key={key} className="pixel-btn btn-blue" style={styles.actionBtn} onClick={() => startGame(key)}>
                  {level.name}
                  <div style={styles.progressBar}>
                    <div style={{...styles.progressFill, width: `${(s.mastered / s.total) * 100}%`}} />
                  </div>
                  <span style={styles.progressText}>
                    <PixelIcon e="✅" /> 已掌握 {s.mastered} / {s.total} 字{s.due > 0 ? iconize(`・🔁 待複習 ${s.due} 字`) : ''}
                  </span>
                </button>
              );
            })}
            <button
              className={`pixel-btn ${mistakeList.length > 0 ? 'btn-red' : 'btn-gray'}`}
              style={styles.actionBtn}
              disabled={mistakeList.length === 0}
              onClick={() => startGame('mistakes')}
            >
              <PixelIcon e="📕" /> 錯字本複習（{mistakeList.length} 字）
              <br /><span style={styles.progressText}>{mistakeList.length > 0 ? '答對就能移出錯字本' : '目前沒有錯字，太棒了！'}</span>
            </button>
          </div>
          <button className="pixel-btn btn-yellow" style={{...styles.actionBtn, marginTop: '15px', color: '#4a4a4a'}} onClick={() => setGameState('badges')}>
            <PixelIcon e="🏅" /> 我的徽章（{BADGES.filter(b => earnedBadges[b.id]).length} / {BADGES.length}）
          </button>
          <button className="pixel-btn btn-gray" style={{...styles.actionBtn, marginTop: '15px'}} onClick={onBack}><PixelIcon e="⬅" /> 返回主頁</button>
        </div>
      )}

      {/* 徽章牆 */}
      {gameState === 'badges' && (
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}><PixelIcon e="🏅" /> 我的徽章</h2>
          <p style={{fontSize: '1.1rem', color: '#4a4a4a'}}>
            已收集 {BADGES.filter(b => earnedBadges[b.id]).length} / {BADGES.length} 枚・連續練習 {userData.stats?.streak || 0} 天・已掌握 {countMastered(progress)} 字
          </p>
          <div style={styles.badgeGrid}>
            {BADGES.map(b => {
              const got = Boolean(earnedBadges[b.id]);
              return (
                <div key={b.id} style={{...styles.badgeCard, opacity: got ? 1 : 0.55}}>
                  <img src={b.icon} alt={b.name} style={{...styles.badgeIcon, filter: got ? 'none' : 'grayscale(1)'}} />
                  <div style={styles.badgeName}>{got ? b.name : '？？？'}</div>
                  <div style={styles.badgeDesc}>{b.desc}</div>
                  <div style={styles.badgeReward}>{iconize(got ? '✅ 已獲得' : `🎁 ${b.reward} 金幣`)}</div>
                </div>
              );
            })}
          </div>
          <button className="pixel-btn btn-gray" style={{...styles.actionBtn, marginTop: '20px'}} onClick={() => setGameState('menu')}><PixelIcon e="⬅" /> 回修練場選單</button>
        </div>
      )}

      {/* 2. 預載畫面 */}
      {gameState === 'loading' && (
        <div className="pixel-card" style={styles.card}>
          <h2 style={{fontSize: '2rem', color: '#4a4a4a'}}><PixelIcon e="⏳" /> 正在準備字卡資料...</h2>
        </div>
      )}

      {/* 3. 閃卡畫面 */}
      {gameState === 'flashcard' && (
        <div className="pixel-card" style={styles.card}>
          <h3 style={{color: '#4a4a4a', margin: '0 0 10px 0'}}>
            <PixelIcon e="🧠" /> 記憶時間 ({currentCardIndex + 1}/{targetWords.length})
            {cardTags[targetWords[currentCardIndex]] && (
              <span style={{...styles.cardTag, backgroundColor: TAG_LABELS[cardTags[targetWords[currentCardIndex]]].color}}>
                {iconize(TAG_LABELS[cardTags[targetWords[currentCardIndex]]].text)}
              </span>
            )}
          </h3>

          <div
            className="pixel-box"
            style={{...styles.flashcard, backgroundColor: isFlipped ? '#f9f9f9' : '#ffffff'}}
            onClick={() => setIsFlipped(!isFlipped)}
          >
            {!isFlipped ? (
              <>
                <div style={styles.cardHint}><PixelIcon e="👉" /> 點擊翻面查看讀音、筆順與字義</div>
                <div style={styles.cardWordBig}>{targetWords[currentCardIndex]}</div>
              </>
            ) : (
              <CardBack char={targetWords[currentCardIndex]} info={dictCache[targetWords[currentCardIndex]]} />
            )}
          </div>

          <div style={{display: 'flex', gap: '15px', justifyContent: 'center', width: '100%'}}>
            {currentCardIndex > 0 && (
              <button
                className="pixel-btn btn-gray"
                style={{...styles.actionBtn, flex: 1}}
                onClick={() => {
                  setCurrentCardIndex(prev => prev - 1);
                  setIsFlipped(false);
                }}
              >
                <PixelIcon e="⬅" /> 上一個字
              </button>
            )}

            {currentCardIndex < targetWords.length - 1 ? (
              <button
                className="pixel-btn btn-yellow"
                style={{...styles.actionBtn, flex: currentCardIndex === 0 ? 'none' : 1, width: currentCardIndex === 0 ? '100%' : 'auto'}}
                onClick={() => {
                  setCurrentCardIndex(prev => prev + 1);
                  setIsFlipped(false);
                }}
              >
                下一個字 <PixelIcon e="➔" />
              </button>
            ) : (
              <button className="pixel-btn btn-red" style={{...styles.actionBtn, flex: 1}} onClick={startQuiz}>
                <PixelIcon e="⚔️" /> 開始驗收！
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4. 測驗畫面：看字選音／看音選字／詞語填空 */}
      {gameState === 'quiz' && q && fight && (
        <div className="pixel-card" style={styles.card}>
          <MonsterArena fight={fight} hero={avatarOf(userData)} banner={banner} />

          <div style={styles.quizPromptBox}>
            {q.type === 'reading' && <>請問 <span style={styles.quizTargetWord}>「{q.prompt}」</span> 的讀音是什麼？</>}
            {q.type === 'char' && <>讀音 <span style={styles.quizBopomofo}>{q.prompt}</span> 是哪一個字？</>}
            {q.type === 'word' && <>哪一個字可以填進 <WordChip word={q.prompt} fontFamily={KAITI_FONT} large /> ？</>}
            {q.type === 'flower' && (
              <>
                <img src={flowerIcon} alt="" style={styles.inlineIcon} />花瓣上的字都有「<span style={{color: '#2f6fb5'}}>{q.key}</span>」。
                哪一個字讀 <span style={styles.quizBopomofo}>{q.reading}</span>
                {q.word && <>，可以組成 <WordChip word={q.word.replaceAll(q.targetWord, '＿')} fontFamily={KAITI_FONT} /></>}？
              </>
            )}
          </div>

          {q.type === 'flower' && <ComponentFlower keyChar={q.key} keyStrokeCount={q.keyStrokeCount} petals={q.petals} fontFamily={KAITI_FONT} />}

          {/* 🌟 測驗選項區塊，維持完美的 2x2 網格 */}
          <div style={styles.optionsGrid}>
            {q.options.map((opt, idx) => (
              <button
                key={`${q.targetWord}-${idx}`}
                className="pixel-btn btn-blue"
                style={optionStyle(opt, q.type === 'reading' ? styles.optionBtnBopo : styles.optionBtnChar)}
                disabled={picked !== null || fight.status !== 'fight'}
                onClick={() => handleAnswer(opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 6. 結算畫面 */}
      {gameState === 'result' && roundSummary && (
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}>{roundSummary.won ? <><PixelIcon e="🎉" /> <TitleText text="打倒魔王了！" /></> : <><PixelIcon e="😵" /> <TitleText text="勇者倒下了" /></>}</h2>
          <div className="pixel-box" style={styles.scoreBox}>
            第一次作答正確數：<span style={{fontSize:'2.5rem', fontWeight:'bold', color:'#8ca279'}}>{roundSummary.score}</span> / {roundSummary.answered}

            <div style={styles.summaryRow}>
              <span style={styles.summaryChip}><PixelIcon e="🆕" /> 新學 {roundSummary.newChars} 字</span>
              <span style={styles.summaryChip}><PixelIcon e="🏆" /> 新掌握 {roundSummary.newlyMastered} 字</span>
              <span style={styles.summaryChip}><PixelIcon e="📕" /> 收進錯字本 {roundSummary.toMistakeBook} 字</span>
              {roundSummary.crits > 0 && <span style={styles.summaryChip}>爆擊 {roundSummary.crits} 次</span>}
            </div>

            {roundSummary.earned.length > 0 && (
              <div style={styles.newBadgeBox}>
                <div style={{fontSize: '1.4rem', fontWeight: 'bold', color: '#c0392b'}}><PixelIcon e="🏅" /> 獲得新徽章！（加發 {roundSummary.bonus} 金幣）</div>
                <div style={styles.newBadgeRow}>
                  {roundSummary.earned.map(b => (
                    <div key={b.id} style={styles.newBadge}>
                      <img src={b.icon} alt={b.name} style={styles.badgeIcon} />
                      <div style={styles.badgeName}>{b.name}</div>
                      <div style={styles.badgeDesc}>{b.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{marginTop: '20px'}}>
              {roundSummary.won ? (
                <GiftBox coins={roundSummary.coins} />
              ) : (
                <div style={{color: '#b97a7a', fontSize: '1.3rem'}}>
                  <PixelIcon e="😢" /> 這次沒有打倒王，沒有禮包。{roundSummary.answered < targetWords.length ? `還有 ${targetWords.length - roundSummary.answered} 個字沒考到，` : ''}答過的字都有記下來，再來一局吧！
                </div>
              )}
            </div>
          </div>

          <div style={styles.btnGroup}>
            <button className="pixel-btn btn-red" style={styles.actionBtn} onClick={() => startGame(levelKeyRef.current)} disabled={isSubmitting}><PixelIcon e="⚔️" /> 再打一局</button>
            <button className="pixel-btn btn-blue" style={styles.actionBtn} onClick={() => setGameState('menu')} disabled={isSubmitting}>回修練場選單</button>
            <button className="pixel-btn btn-gray" style={styles.actionBtn} onClick={onBack} disabled={isSubmitting}>回首頁</button>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  optionRight: { backgroundColor: '#8ca279', color: '#fff', opacity: 1 },
  optionWrong: { backgroundColor: '#c0392b', color: '#fff', opacity: 1 },
  // 識字量測驗維持原本的像素字：把全站字型變數換回來，裡面的按鈕、徽章也會跟著用像素字
  container: { width: '100%', '--app-font': 'var(--classic-font)', fontFamily: 'var(--app-font)' },
  card: { padding: '30px', textAlign: 'center', backgroundColor: '#f2efeb' },
  title: { fontSize: 'clamp(1.6rem, 6.5vw, 2.2rem)', color: '#4a4a4a', borderBottom: '4px dashed #4a4a4a', paddingBottom: '15px', marginBottom: '20px' },
  desc: { fontSize: '1.3rem', color: '#4a4a4a', marginBottom: '30px' },
  btnGroup: { display: 'flex', flexDirection: 'column', gap: '15px' },
  actionBtn: { padding: '15px', fontSize: 'clamp(1.1rem, 4.6vw, 1.5rem)', width: '100%' },
  
  flashcard: { position: 'relative', minHeight: '320px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', margin: '20px 0', border: '8px solid #4a4a4a', cursor: 'pointer', transition: 'background-color 0.2s' },
  cardHint: { position: 'absolute', top: '15px', width: '100%', textAlign: 'center', fontSize: '1.1rem', color: '#7f8c8d' },
  cardWordBig: { fontSize: '9rem', fontWeight: 300, color: '#2c3e50', marginTop: '20px', fontFamily: KAITI_FONT },
  cardBack: { width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '45px 15px 15px 15px', boxSizing: 'border-box' },
  backHeader: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '20px', marginBottom: '15px' },
  backMeta: { display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '1.2rem', color: '#4a4a4a', textAlign: 'left' },
  readingsContainer: { width: '100%', display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'left' },
  readingBlock: { backgroundColor: '#fff', border: '2px solid #d6b75a', padding: '10px 12px' },
  zhuyinBadge: { display: 'inline-block', backgroundColor: '#d6b75a', color: '#4a4a4a', padding: '4px 12px', fontSize: '1.4rem', fontWeight: 'bold', border: '2px solid #4a4a4a' },
  defList: { margin: '8px 0 0 0', paddingLeft: '1.4em' },
  defItem: { fontSize: '1.15rem', color: '#4a4a4a', marginBottom: '6px', lineHeight: '1.5' },
  typeTag: { display: 'inline-block', fontSize: '0.85rem', backgroundColor: '#6e85b7', color: '#fff', padding: '0 6px', marginRight: '6px', borderRadius: '3px' },
  defExample: { fontSize: '1rem', color: '#7f8c8d' },
  wordsRow: { width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '4px', marginTop: '15px' },
  flowerSection: { width: '100%', marginTop: '20px', paddingTop: '15px', borderTop: '2px dashed #d6b75a' },
  flowerHint: { fontSize: '0.95rem', color: '#7f8c8d', marginBottom: '6px' },
  flowerTitle: { fontWeight: 'bold', color: '#c0392b', fontSize: '1.2rem', marginBottom: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' },
  inlineIcon: { height: '1.4em', verticalAlign: 'middle', marginRight: '6px' },
  badgeGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '12px', margin: '15px 0' },
  badgeCard: { backgroundColor: '#fff', border: '3px solid #4a4a4a', boxShadow: '3px 3px 0 #4a4a4a', padding: '12px 8px' },
  badgeIcon: { width: '64px', height: '64px', objectFit: 'contain' },
  badgeName: { fontWeight: 'bold', fontSize: '1.15rem', color: '#2c3e50', marginTop: '6px' },
  badgeDesc: { fontSize: '0.9rem', color: '#7f8c8d', marginTop: '4px', lineHeight: 1.4 },
  badgeReward: { fontSize: '0.9rem', color: '#d6b75a', fontWeight: 'bold', marginTop: '6px' },
  newBadgeBox: { marginTop: '20px', padding: '15px', backgroundColor: '#fdf6e3', border: '3px dashed #d6b75a' },
  newBadgeRow: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '12px', marginTop: '10px' },
  newBadge: { width: '140px', backgroundColor: '#fff', border: '3px solid #4a4a4a', padding: '10px 6px' },
  sourceNote: { width: '100%', marginTop: '15px', fontSize: '0.8rem', color: '#95a5a6', textAlign: 'right' },
  
  quizPromptBox: { padding: 'clamp(12px, 3vw, 20px)', backgroundColor: '#e8e8e8', fontSize: 'clamp(1.05rem, 4.2vw, 1.5rem)', lineHeight: 1.8, color: '#4a4a4a', border: '4px solid #4a4a4a', margin: '20px 0', fontWeight: 'bold' },
  quizTargetWord: { fontSize: 'clamp(1.6rem, 7vw, 2.4rem)', color: '#c0392b', fontFamily: KAITI_FONT, fontWeight: 300 },
  quizBopomofo: { fontSize: 'clamp(1.15rem, 5vw, 1.7rem)', color: '#c0392b', backgroundColor: '#fff', padding: '1px 8px', border: '2px solid #c0392b', whiteSpace: 'nowrap' },
  optionBtnChar: { fontSize: 'clamp(2.2rem, 10vw, 3.2rem)', padding: '15px 6px', lineHeight: '1.2', fontFamily: KAITI_FONT, fontWeight: 300 },
  optionsGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginTop: '20px' },
  optionBtnBopo: { fontSize: 'clamp(1.1rem, 5vw, 1.8rem)', padding: '25px 6px', lineHeight: '1.3' },
  
  
  scoreBox: { padding: '30px', backgroundColor: '#e8e8e8', margin: '20px 0' },
  summaryRow: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', marginTop: '15px' },
  summaryChip: { backgroundColor: '#fff', border: '2px solid #4a4a4a', padding: '4px 10px', fontSize: '1.1rem' },
  progressBar: { height: '10px', backgroundColor: 'rgba(255,255,255,0.35)', margin: '8px 0 6px', border: '2px solid #2c3e50' },
  progressFill: { height: '100%', backgroundColor: '#f1c40f' },
  progressText: { fontSize: '1rem', color: '#f2efeb' },
  cardTag: { display: 'inline-block', marginLeft: '10px', color: '#fff', fontSize: '0.95rem', padding: '2px 8px', verticalAlign: 'middle' },
  moneyIcon: { height: '30px', objectFit: 'contain', verticalAlign: 'middle' },
};

export default VocabGame;