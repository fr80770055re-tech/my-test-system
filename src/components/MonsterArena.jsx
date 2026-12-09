import { BattleAvatar } from './BattleVisuals';
import { MAX_HEARTS } from '../utils/monsterBattle';
import heartImg from '../assets/monsters/other_heart_01.png';
import shurikenImg from '../assets/icons/other_shuriken.png';
import thunderImg from '../assets/icons/other_thunder_01.png';
import crownImg from '../assets/icons/other_crown_01.png';

// 🌟 打怪畫面上半部：勇者（學生自己的造型）對上怪物，愛心、怪物血條、關卡進度
// fight 來自 utils/monsterBattle.js；每次 fx 改變（攻擊、被打、登場）都用 key 重播一次動畫
const MONSTER_ANIM = { hit: 'mb-monster-hurt', miss: 'mb-monster-attack', enter: 'mb-monster-enter', flee: 'mb-monster-flee' };

const MonsterArena = ({ fight, hero, banner, compact = false }) => {
  const monster = fight.monsters[fight.stage];
  const isBoss = Boolean(monster.boss);
  const defeated = fight.fx === 'hit' && fight.hp === 0;
  const monsterAnim = defeated ? 'mb-monster-defeat' : MONSTER_ANIM[fight.fx] || '';
  const heroAnim = fight.fx === 'hit' ? 'mb-hero-attack' : fight.fx === 'miss' ? 'mb-hero-hurt' : '';
  const heroSize = compact ? 76 : 104;
  const monsterSize = (isBoss ? 1.35 : 1) * (compact ? 76 : 100);

  return (
    <div className="pixel-box" style={styles.arena}>
      <div style={styles.topRow}>
        <div style={styles.hearts} aria-label={`勇者還有 ${fight.hearts} 顆愛心`}>
          {Array.from({ length: MAX_HEARTS }, (_, i) => (
            <img
              key={i}
              src={heartImg}
              alt=""
              className={fight.fx === 'miss' && i === fight.hearts ? 'mb-heart-lost' : ''}
              style={{ ...styles.heart, filter: i < fight.hearts ? 'none' : 'grayscale(1)', opacity: i < fight.hearts ? 1 : 0.3 }}
            />
          ))}
        </div>
        <div style={styles.stageDots} aria-label={`第 ${fight.stage + 1} 隻，共 ${fight.monsters.length} 隻`}>
          {fight.monsters.map((m, i) => (
            m.boss
              ? <img key={i} src={crownImg} alt="" style={{ ...styles.stageCrown, opacity: i <= fight.stage ? 1 : 0.35 }} />
              : <span key={i} style={{ ...styles.stageDot, backgroundColor: i < fight.stage ? '#8ca279' : i === fight.stage ? '#d6b75a' : '#ccc' }} />
          ))}
        </div>
      </div>

      <div style={{ ...styles.field, minHeight: compact ? 130 : 170 }}>
        <div key={`hero-${fight.fxKey}`} className={heroAnim} style={styles.hero}>
          <BattleAvatar avatar={hero} size={heroSize} />
        </div>

        {fight.fx === 'hit' && <img key={`s-${fight.fxKey}`} src={shurikenImg} alt="" className="mb-shuriken" style={styles.shuriken} />}
        {fight.fx === 'hit' && fight.crit && (
          <>
            <img key={`s2-${fight.fxKey}`} src={shurikenImg} alt="" className="mb-shuriken mb-shuriken-2" style={{ ...styles.shuriken, bottom: '62%' }} />
            <div key={`c-${fight.fxKey}`} className="mb-crit" style={styles.crit}>爆擊！</div>
          </>
        )}
        {fight.fx === 'miss' && <img key={`t-${fight.fxKey}`} src={thunderImg} alt="" className="mb-thunder" style={styles.thunder} />}

        <div style={styles.monsterCol}>
          <div style={styles.monsterName}>
            {isBoss && <img src={crownImg} alt="" style={styles.nameCrown} />}{monster.name}
          </div>
          <div style={styles.hpBar} role="meter" aria-label={`${monster.name} 的血量`} aria-valuemin={0} aria-valuemax={fight.maxHp} aria-valuenow={fight.hp}>
            <div style={{ ...styles.hpFill, width: `${(fight.hp / fight.maxHp) * 100}%`, backgroundColor: isBoss ? '#c0392b' : '#e67e22' }} />
          </div>
          <img
            key={`m-${fight.stage}-${fight.fxKey}`}
            src={monster.img}
            alt={monster.name}
            className={monsterAnim}
            style={{ ...styles.monster, width: monsterSize, height: monsterSize }}
          />
        </div>
      </div>

      {banner && <div className="pixel-badge" style={styles.banner}>{banner}</div>}
    </div>
  );
};

const styles = {
  arena: { position: 'relative', padding: '10px 12px', marginBottom: '14px', backgroundColor: '#e9f0f7', overflow: 'hidden' },
  topRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  hearts: { display: 'flex', gap: '4px' },
  heart: { width: '22px', height: 'auto', imageRendering: 'pixelated' },
  stageDots: { display: 'flex', alignItems: 'center', gap: '6px' },
  stageDot: { width: '12px', height: '12px', border: '2px solid #4a4a4a' },
  stageCrown: { width: '22px', height: 'auto', imageRendering: 'pixelated' },
  field: { position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '6px', padding: '0 4%' },
  hero: { position: 'relative', zIndex: 2 },
  monsterCol: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', zIndex: 1 },
  monsterName: { fontWeight: 'bold', fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '4px' },
  nameCrown: { width: '18px', height: 'auto', imageRendering: 'pixelated' },
  hpBar: { width: '110px', height: '12px', border: '3px solid #4a4a4a', backgroundColor: '#fff' },
  hpFill: { height: '100%', transition: 'width 0.2s steps(3)' },
  monster: { objectFit: 'contain', imageRendering: 'pixelated' },
  shuriken: { position: 'absolute', left: '22%', bottom: '40%', width: '30px', height: 'auto', imageRendering: 'pixelated', zIndex: 3, pointerEvents: 'none' },
  thunder: { position: 'absolute', left: '6%', top: '0', width: '44px', height: 'auto', imageRendering: 'pixelated', zIndex: 3, pointerEvents: 'none' },
  crit: { position: 'absolute', left: '50%', top: '18%', zIndex: 5, padding: '2px 10px', fontSize: '1.5rem', fontWeight: 'bold', color: '#fff', backgroundColor: '#e67e22', border: '3px solid #4a4a4a', whiteSpace: 'nowrap', pointerEvents: 'none' },
  banner: { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 4, padding: '8px 16px', fontSize: '1.2rem', fontWeight: 'bold', whiteSpace: 'nowrap', backgroundColor: '#fffbe6' },
};

export default MonsterArena;
