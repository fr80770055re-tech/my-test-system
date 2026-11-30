// =========================================================================
// 🔊 搶答對抗音效：用 Web Audio 即時合成 8-bit 風格短音，不用下載音檔
// 瀏覽器規定要使用者點過畫面才能出聲，所以第一次點擊時才真正開啟音效
// =========================================================================

const MUTE_KEY = 'battle-sound-muted';

let ctx = null;
let muted = (() => {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
})();
const listeners = new Set();

const getCtx = () => {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
};

// 第一次點擊／觸控畫面時解鎖音效（學生被強制跳進對抗時可能還沒點過）
if (typeof window !== 'undefined') {
  const unlock = () => {
    getCtx();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

export const isSoundMuted = () => muted;
export const setSoundMuted = (value) => {
  muted = value;
  try { localStorage.setItem(MUTE_KEY, value ? '1' : '0'); } catch { /* 無痕模式存不了也沒關係 */ }
  listeners.forEach(fn => fn(value));
};
export const subscribeSoundMuted = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// 播一串音符：[頻率 Hz, 開始秒, 長度秒]
const playNotes = (notes, { type = 'square', volume = 0.12 } = {}) => {
  if (muted) return;
  const ac = getCtx();
  if (!ac || ac.state !== 'running') return;
  const t0 = ac.currentTime + 0.01;
  notes.forEach(([freq, start, dur, endFreq]) => {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0 + start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + start + dur);
    gain.gain.setValueAtTime(volume, t0 + start);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + dur + 0.02);
  });
};

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G4 = 392, A4 = 440;

const SOUNDS = {
  join: () => playNotes([[G5, 0, 0.08], [C6, 0.08, 0.12]], { volume: 0.08 }),            // 有人進場：叮咚
  start: () => playNotes([[C5, 0, 0.1], [E5, 0.1, 0.1], [G5, 0.2, 0.1], [C6, 0.3, 0.25]]), // 開始對抗
  question: () => playNotes([[G5, 0, 0.08], [G5, 0.1, 0.08], [C6, 0.2, 0.18]], { volume: 0.1 }), // 新題目
  tick: () => playNotes([[1500, 0, 0.04]], { volume: 0.06 }),                              // 最後 5 秒滴答
  timeUp: () => playNotes([[A4, 0, 0.35, 220]], { type: 'sawtooth', volume: 0.08 }),        // 時間到
  select: () => playNotes([[880, 0, 0.05]], { volume: 0.08 }),                              // 按下答案
  correct: () => playNotes([[E5, 0, 0.09], [G5, 0.09, 0.09], [E6, 0.18, 0.22]]),            // 答對
  wrong: () => playNotes([[220, 0, 0.18, 150], [150, 0.18, 0.28, 110]], { type: 'sawtooth', volume: 0.09 }), // 答錯
  reveal: () => playNotes([[C6, 0, 0.12], [G5, 0.12, 0.2]], { type: 'triangle', volume: 0.18 }), // 老師端公布答案
  fanfare: () => playNotes([                                                                // 結算
    [G4, 0, 0.12], [C5, 0.12, 0.12], [E5, 0.24, 0.12], [G5, 0.36, 0.2],
    [E5, 0.6, 0.1], [G5, 0.7, 0.45], [C6, 0.7, 0.45],
  ]),
};

export const playSound = (name) => {
  try { SOUNDS[name]?.(); } catch { /* 音效失敗不影響遊戲 */ }
};
