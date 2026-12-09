import { useEffect, useRef, useSyncExternalStore } from 'react';
import { SHOP_ITEMS, DEFAULT_BASE_URL, getAccessoryLayerStyle, getItemEffect } from '../data/shopItems';
import ItemImage from './ItemImage';
import { TEAM_LABELS, TEAM_COLORS, redShare } from '../utils/battle';
import { BATTLE_ICONS } from '../data/battleIcons';
import { isSoundMuted, setSoundMuted, subscribeSoundMuted, playSound } from '../utils/battleSound';

// =========================================================================
// 🌟 搶答對抗的視覺小元件：頭像、紅藍戰況條、彩帶
// =========================================================================

// DOTOWN 小圖示：跟文字並排時自動對齊文字大小
export const Ico = ({ n, size = '1.25em', style }) => (
  <img src={BATTLE_ICONS[n]} alt="" aria-hidden="true" style={{ display: 'inline-block', width: size, height: size, objectFit: 'contain', verticalAlign: '-0.25em', ...style }} />
);

// 學生目前穿戴的造型（與班級經營卡片同一種疊法：底圖角色 + 飾品），不加外框，讓造型本身當主角
export const BattleAvatar = ({ avatar, size = 56 }) => {
  const baseItem = SHOP_ITEMS.find(item => item.id === (avatar?.base || 'base_bear'));
  const accItem = avatar?.accessory ? SHOP_ITEMS.find(item => item.id === avatar.accessory) : null;
  return (
    <div style={{ position: 'relative', flexShrink: 0, width: size, height: size, overflow: 'hidden' }}>
      <ItemImage src={baseItem ? baseItem.imageUrl : DEFAULT_BASE_URL} effect={getItemEffect(baseItem, avatar)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      {accItem && (
        <ItemImage src={accItem.imageUrl} effect={getItemEffect(accItem, avatar)} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', zIndex: 2, ...getAccessoryLayerStyle(accItem) }} />
      )}
    </div>
  );
};

// 紅藍戰況條：依兩隊平均分的比例推來推去，像拔河
export const TeamBattleBar = ({ teams, large = false }) => {
  const red = redShare(teams);
  const height = large ? 56 : 40;
  return (
    <div style={{ width: '100%' }} aria-label={`紅隊平均 ${teams?.red?.avg || 0} 分，藍隊平均 ${teams?.blue?.avg || 0} 分`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: large ? '1.3rem' : '1.05rem', marginBottom: '4px' }}>
        <span><Ico n="red" /> {TEAM_LABELS.red}（{teams?.red?.count || 0} 人）</span>
        <span>{TEAM_LABELS.blue}（{teams?.blue?.count || 0} 人） <Ico n="blue" /></span>
      </div>
      <div style={{ position: 'relative', display: 'flex', height, border: '4px solid #4a4a4a', backgroundColor: TEAM_COLORS.blue, overflow: 'hidden' }}>
        <div className="battle-bar-fill" style={{ width: `${red}%`, backgroundColor: TEAM_COLORS.red }} />
        <span style={{ ...barNum, left: '10px' }}>{teams?.red?.avg || 0}</span>
        <span style={{ ...barNum, right: '10px' }}>{teams?.blue?.avg || 0}</span>
        {/* 中線：哪隊越過中線就領先 */}
        <span style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: '3px', marginLeft: '-1px', backgroundColor: '#f2efeb', opacity: 0.8 }} />
      </div>
    </div>
  );
};
const barNum = {
  position: 'absolute', top: '50%', transform: 'translateY(-50%)', color: '#fff', fontWeight: 'bold', fontSize: '1.3rem',
  fontVariantNumeric: 'tabular-nums', textShadow: '1px 0 #4a4a4a, -1px 0 #4a4a4a, 0 1px #4a4a4a, 0 -1px #4a4a4a',
};

// 彩帶噴發：從畫面下方兩側往上噴，約 2 秒後自己消失；系統設定「減少動態效果」時不播放
const CONFETTI_COLORS = ['#d6b75a', '#b97a7a', '#6e85b7', '#8ca279', '#f2efeb', '#e8a87c'];
export const Confetti = ({ burstKey, amount = 120 }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    if (burstKey == null) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const pieces = Array.from({ length: amount }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? w * 0.1 : w * 0.9,
        y: h,
        vx: (fromLeft ? 1 : -1) * (2 + Math.random() * 7),
        vy: -(12 + Math.random() * 10),
        size: 6 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      };
    });
    let frame;
    const start = performance.now();
    const draw = (t) => {
      ctx.clearRect(0, 0, w, h);
      pieces.forEach((p) => {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); // 方形紙片，配合像素風
        ctx.restore();
      });
      if (t - start < 2400) frame = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, w, h);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [burstKey, amount]);
  return <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 3000 }} />;
};

// 🔊 音效開關：固定在右下角，記在這台裝置上（老師投影時可以一鍵靜音）
export const SoundToggle = () => {
  const muted = useSyncExternalStore(subscribeSoundMuted, isSoundMuted);
  return (
    <button
      type="button"
      className="pixel-btn btn-ghost"
      style={{ position: 'fixed', right: '16px', bottom: '16px', zIndex: 2500, padding: '8px 12px', fontSize: '1.3rem' }}
      onClick={() => { setSoundMuted(!muted); if (muted) playSound('select'); }}
      aria-label={muted ? '開啟音效' : '關閉音效'}
      title={muted ? '開啟音效' : '關閉音效'}
    >
      <Ico n="sound" size="1.4em" style={muted ? { opacity: 0.35 } : null} />
      {muted && <Ico n="wrong" size="0.8em" style={{ marginLeft: '-0.6em', verticalAlign: '-0.05em' }} />}
    </button>
  );
};
