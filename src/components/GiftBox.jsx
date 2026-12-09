import { useState } from 'react';
import presentImg from '../assets/icons/event_present_01.png';
import moneyIconImg from '../assets/money.png';
import glitterImg from '../assets/icons/other_glitter_02.png';

// 🌟 打倒王之後的禮包：金幣在打贏當下就已經存好，這裡只是讓孩子點開看抽到多少
const GiftBox = ({ coins }) => {
  const [opened, setOpened] = useState(false);
  if (!opened) {
    return (
      <div style={styles.wrap}>
        <button type="button" className="gift-wobble" style={styles.boxBtn} onClick={() => setOpened(true)} aria-label="打開禮包">
          <img src={presentImg} alt="" style={styles.box} />
        </button>
        <div style={styles.hint}>點一下打開禮包！</div>
      </div>
    );
  }
  return (
    <div style={styles.wrap}>
      <div className="gift-open" style={styles.reveal}>
        <img src={glitterImg} alt="" style={{ ...styles.sparkle, left: 0, top: 0 }} />
        <img src={glitterImg} alt="" style={{ ...styles.sparkle, right: 0, top: '10px' }} />
        <img src={moneyIconImg} alt="" style={styles.coin} />
        <span style={styles.amount}>+{coins}</span>
      </div>
      <div style={styles.hint} role="status">{coins >= 21 ? '大獎！' : coins >= 11 ? '運氣不錯！' : ''}抽到 {coins} 金幣！</div>
    </div>
  );
};

const styles = {
  wrap: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', margin: '10px 0' },
  boxBtn: { background: 'none', border: 'none', padding: 0, cursor: 'pointer' },
  box: { width: '110px', height: 'auto', imageRendering: 'pixelated', display: 'block' },
  hint: { fontSize: '1.3rem', fontWeight: 'bold', color: '#4a4a4a' },
  reveal: { position: 'relative', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 26px' },
  sparkle: { position: 'absolute', width: '26px', height: 'auto', imageRendering: 'pixelated' },
  coin: { width: '64px', height: 'auto', imageRendering: 'pixelated' },
  amount: { fontSize: '3rem', fontWeight: 'bold', color: '#d6b75a', textShadow: '3px 3px 0 #4a4a4a' },
};

export default GiftBox;
