import { useEffect, useRef, useState } from 'react';
import TitleText from './TitleText';
import { doc, updateDoc, increment } from 'firebase/firestore';
import { db } from '../firebase';
import PixelIcon from './PixelIcon';
import MonsterArena from './MonsterArena';
import GiftBox from './GiftBox';
import { avatarOf } from '../utils/battle';
import { planStages, newFight, fightHit, fightMiss, fightNext, rollGift } from '../utils/monsterBattle';
import { MATH_LEVELS, makeMultiplication } from '../utils/multiplication';
import { pickMonsters } from '../data/monsters';
import { useIsMobile } from '../hooks/useIsMobile';

// =========================================================================
// 🌟 乘法打怪：答對勇者攻擊、答錯怪物攻擊扣一顆愛心；三隻小怪＋一隻王，共要答對 20 題
// 不限時，慢慢想也沒關係；打倒王就開禮包（1～30 金幣），愛心歸零就輸了、沒有禮包
// =========================================================================
const ROUND_CORRECT = 20;
const HIT_DELAY = 650;     // 答對：看完攻擊動畫再出下一題
const MISS_DELAY = 1300;   // 答錯：多停一下，讓孩子看清楚正確答案
const NEXT_DELAY = 900;    // 打倒一隻：等牠倒下再換下一隻

const MathGame = ({ user, userData, onBack }) => {
  const isMobile = useIsMobile();
  const [gameState, setGameState] = useState('menu'); // 'menu' | 'playing' | 'result'
  const [levelKey, setLevelKey] = useState('basic');
  const [fight, setFight] = useState(null);
  const [currentQ, setCurrentQ] = useState(null);
  const [picked, setPicked] = useState(null); // 剛點的選項：動畫播放中鎖住按鈕、標出對錯
  const [correctCount, setCorrectCount] = useState(0);
  const [result, setResult] = useState(null); // { won, gift }
  const [saveError, setSaveError] = useState(false);
  const timers = useRef([]);
  const sizes = useRef([]);

  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const startGame = (key) => {
    timers.current.forEach(clearTimeout);
    sizes.current = planStages(ROUND_CORRECT);
    setLevelKey(key);
    setFight(newFight(pickMonsters(sizes.current.length - 1), sizes.current[0]));
    setCurrentQ(makeMultiplication(key));
    setPicked(null);
    setCorrectCount(0);
    setResult(null);
    setSaveError(false);
    setGameState('playing');
  };

  const finish = async (won) => {
    const gift = won ? rollGift() : 0;
    setResult({ won, gift });
    setGameState('result');
    if (gift > 0) {
      try {
        await updateDoc(doc(db, "users", user.uid), { coins: increment(gift) });
      } catch (error) {
        console.error("禮包金幣發放失敗", error);
        setSaveError(true);
      }
    }
  };

  const handleAnswer = (selected) => {
    if (picked !== null || !fight || fight.status !== 'fight') return;
    const correct = selected === currentQ.answer;
    const next = correct ? fightHit(fight) : fightMiss(fight);
    setPicked(selected);
    setFight(next);
    if (correct) setCorrectCount(c => c + 1);

    later(() => {
      setPicked(null);
      if (next.status === 'lost' || next.status === 'won') {
        later(() => finish(next.status === 'won'), next.status === 'won' ? NEXT_DELAY : 300);
        return;
      }
      setCurrentQ(q => makeMultiplication(levelKey, Math.random, q.text));
      if (next.status === 'cleared') {
        later(() => setFight(f => fightNext(f, sizes.current[f.stage + 1])), NEXT_DELAY - HIT_DELAY + 200);
      }
    }, correct ? HIT_DELAY : MISS_DELAY);
  };

  const monster = fight?.monsters[fight.stage];
  const banner = !fight ? null
    : fight.status === 'won' ? `打倒${monster.name}了！`
    : fight.status === 'lost' ? '勇者倒下了…'
    : fight.status === 'cleared' ? `打倒${monster.name}！`
    : fight.fx === 'enter' && fight.stage > 0 ? (monster.boss ? `${monster.name}出現了！` : null)
    : null;

  const optionStyle = (opt) => {
    if (picked === null) return styles.optionBtnNum;
    if (opt === currentQ.answer) return { ...styles.optionBtnNum, ...styles.optionRight };
    if (opt === picked) return { ...styles.optionBtnNum, ...styles.optionWrong };
    return { ...styles.optionBtnNum, opacity: 0.5 };
  };

  return (
    <div style={styles.container}>
      {/* --- 選單畫面 --- */}
      {gameState === 'menu' && (
        <div className="pixel-card" style={styles.card}>
          <h2 style={styles.title}><PixelIcon e="🧮" /> <TitleText text="乘法打怪" /></h2>
          <p style={styles.desc}>答對就攻擊怪物，答錯會被怪物打，扣一顆愛心！打倒三隻小怪和最後的王，就能打開禮包（1～30 金幣）。不限時，慢慢想！</p>

          <div style={styles.btnGroup}>
            {Object.entries(MATH_LEVELS).map(([key, level]) => (
              <button key={key} className={`pixel-btn ${key === 'basic' ? 'btn-blue' : 'btn-green'}`} style={styles.actionBtn} onClick={() => startGame(key)}>
                <PixelIcon e="⚔️" /> <TitleText text={level.name} />
                <br /><span style={styles.levelDesc}>{level.desc}</span>
              </button>
            ))}
          </div>
          <button className="pixel-btn btn-gray" style={{...styles.actionBtn, marginTop: '30px'}} onClick={onBack}><PixelIcon e="⬅" /> <TitleText text="返回主頁" /></button>
        </div>
      )}

      {/* --- 戰鬥畫面 --- */}
      {gameState === 'playing' && fight && currentQ && (
        <div className="pixel-card" style={isMobile ? styles.cardMobile : styles.card}>
          <div style={styles.headerInfo}>
            <span><TitleText text={MATH_LEVELS[levelKey].name} /></span>
            <span style={styles.countBox}>答對 {correctCount} / {ROUND_CORRECT}</span>
          </div>

          <MonsterArena fight={fight} hero={avatarOf(userData)} banner={banner} compact={isMobile} />

          <div className="pixel-box" style={styles.questionDisplay}>
            {currentQ.text}
          </div>

          <div style={styles.optionsGrid}>
            {currentQ.options.map((opt) => (
              <button
                key={`${currentQ.text}-${opt}`}
                className="pixel-btn btn-blue"
                style={optionStyle(opt)}
                disabled={picked !== null || fight.status !== 'fight'}
                onClick={() => handleAnswer(opt)}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* --- 結算畫面 --- */}
      {gameState === 'result' && result && (
        <div className="pixel-card" style={styles.card}>
          {result.won ? (
            <>
              <h2 style={styles.title}><PixelIcon e="🎉" /> <TitleText text="打倒魔王了！" /></h2>
              <div className="pixel-box" style={styles.resultBox}>
                剩下 {fight.hearts} 顆愛心，打倒了王！
                <GiftBox coins={result.gift} />
                {saveError && <div style={styles.error}>網路不穩，金幣可能沒有存到，請告訴老師。</div>}
              </div>
            </>
          ) : (
            <>
              <h2 style={styles.title}><PixelIcon e="😵" /> <TitleText text="勇者倒下了" /></h2>
              <div className="pixel-box" style={styles.resultBox}>
                這次答對 {correctCount} 題，打到第 {fight.stage + 1} 隻怪物。<br />
                再練一次，下次一定打得倒王！
              </div>
            </>
          )}

          <div style={styles.btnGroup}>
            <button className="pixel-btn btn-blue" style={styles.actionBtn} onClick={() => startGame(levelKey)}><TitleText text="再次挑戰" /></button>
            <button className="pixel-btn btn-paper" style={styles.actionBtn} onClick={() => setGameState('menu')}><TitleText text="換關卡" /></button>
            <button className="pixel-btn btn-gray" style={styles.actionBtn} onClick={onBack}><TitleText text="回首頁" /></button>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  container: { width: '100%', fontFamily: 'var(--app-font)' },
  card: { padding: '30px', textAlign: 'center', backgroundColor: '#f2efeb' },
  title: { fontSize: '2.2rem', color: '#4a4a4a', borderBottom: '4px dashed #4a4a4a', paddingBottom: '15px', marginBottom: '20px' },
  desc: { fontSize: '1.3rem', color: '#4a4a4a', marginBottom: '30px' },
  btnGroup: { display: 'flex', flexDirection: 'column', gap: '15px' },
  actionBtn: { padding: '15px', fontSize: '1.5rem', width: '100%' },
  
  cardMobile: { padding: '14px', textAlign: 'center', backgroundColor: '#f2efeb' },
  levelDesc: { fontSize: '1.05rem', color: '#f2efeb' },
  headerInfo: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', fontSize: 'clamp(1rem, 4.2vw, 1.4rem)', fontWeight: 'bold', marginBottom: '10px' },
  countBox: { padding: '4px 10px', whiteSpace: 'nowrap', backgroundColor: '#e8e8e8', border: '4px solid #4a4a4a', color: '#8ca279' },
  
  questionDisplay: { fontSize: 'clamp(2rem, 10vw, 4.5rem)', whiteSpace: 'nowrap', fontWeight: 'bold', color: '#2c3e50', padding: '18px 0', margin: '10px 0', backgroundColor: '#fff', border: '8px solid #4a4a4a' },
  
  optionsGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginTop: '14px' },
  optionBtnNum: { fontSize: 'clamp(2rem, 9vw, 3.2rem)', padding: '14px 0', fontFamily: 'Arial, sans-serif' },
  optionRight: { backgroundColor: '#8ca279', color: '#fff', opacity: 1 },
  optionWrong: { backgroundColor: '#c0392b', color: '#fff', opacity: 1 },
  error: { color: '#c0392b', fontSize: '1.05rem', marginTop: '8px' },
  
  resultBox: { padding: '30px', backgroundColor: '#e8e8e8', margin: '20px 0', fontSize: '1.4rem', color: '#4a4a4a', lineHeight: '1.8' },
};

export default MathGame;