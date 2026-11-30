import { TEAM_LABELS, TEAM_COLORS, BATTLE_REWARDS } from '../utils/battle';
import TitleText from './TitleText';
import { BattleAvatar, TeamBattleBar, Ico } from './BattleVisuals';

const PODIUM_ORDER = [1, 0, 2]; // 頒獎台排法：第 2 名、第 1 名、第 3 名
// 金、銀、銅三色台座：base 是正面，light 是台面亮邊，dark 是底部陰影
const PODIUM_LOOK = [
  { medal: 'rank1', height: 150, base: '#d6b75a', light: '#ecd58f', dark: '#a8893a' },
  { medal: 'rank2', height: 110, base: '#b9bec6', light: '#dde0e5', dark: '#8a9099' },
  { medal: 'rank3', height: 80, base: '#c08a5b', light: '#ddb08a', dark: '#93653f' },
];

// 🌟 搶答對抗結算畫面（老師端與學生端共用）：紅藍勝負、前 5 名、錯題 Top 5
// me：學生端傳入自己的 { rank, score }，只有自己看得到自己的名次
const BattleResults = ({ results, me }) => {
  if (!results) return null;
  const { mode, top5 = [], teams, winner, wrongTop5 = [], playerCount = 0 } = results;

  return (
    <div style={styles.wrap}>
      {mode === 'team' && teams && (
        <section style={styles.section}>
          <h3 style={styles.heading}>{winner ? <><Ico n="rank1" /> <TitleText text={`${TEAM_LABELS[winner]}獲勝！`} /></> : <><Ico n="sparkle" /> <TitleText text="雙方平手！" /></>}</h3>
          <TeamBattleBar teams={teams} large />
        </section>
      )}

      {me && (
        <div className="pixel-badge" style={styles.meBadge}>
          你是第 {me.rank} 名（共 {playerCount} 人）・{me.score} 分
          {me.reward > 0 && <div className="battle-float-up" style={styles.rewardLine}><Ico n="coin" /> 獲得 {me.reward} 元！</div>}
        </div>
      )}
      {!me && results.rewards && (
        <div className="pixel-box" style={styles.paidBox}>
          <span><Ico n="coin" /> 已發給 {results.rewards.paidCount} 位同學，共 {results.rewards.paidTotal} 元</span>
          <span style={styles.paidRule}>
            {mode === 'team' ? `勝隊 ${BATTLE_REWARDS.win}・敗隊 ${BATTLE_REWARDS.lose}（平手都算勝）` : `每人 ${BATTLE_REWARDS.solo}`}
            ・前三名再加 {BATTLE_REWARDS.top.join('／')}
          </span>
        </div>
      )}

      <section style={styles.section}>
        <h3 style={styles.heading}><Ico n="rank1" /> <TitleText text="前 5 名" /></h3>
        {top5.length === 0 ? <p>這場沒有人作答。</p> : (
          <>
            {/* 前三名站上頒獎台，頭像越醒目越有動力去換造型 */}
            <div style={styles.stage}>
              <div className="battle-glow" style={styles.spotlight} aria-hidden="true" />
              {PODIUM_ORDER.filter(i => top5[i]).map((i, order) => {
                const p = top5[i];
                const look = PODIUM_LOOK[i];
                const isChampion = i === 0;
                return (
                  <div key={p.uid} style={styles.podiumSlot}>
                    <div className="battle-rise" style={{ ...styles.podiumPerson, animationDelay: `${300 + (2 - order) * 250}ms` }}>
                      {isChampion && <span className="battle-crown" style={styles.crown} aria-hidden="true"><Ico n="crown" size="1.6em" /></span>}
                      <div style={styles.avatarWrap}>
                        <BattleAvatar avatar={p.avatar} size={isChampion ? 112 : 84} />
                        <span style={styles.avatarShadow} aria-hidden="true" />
                      </div>
                      <span style={{ ...styles.namePlate, borderLeft: mode === 'team' && p.team ? `8px solid ${TEAM_COLORS[p.team]}` : styles.namePlate.border }}>
                        {p.name}
                      </span>
                      <span style={styles.podiumScore}><Ico n={PODIUM_LOOK[p.rank - 1]?.medal || look.medal} /> {p.score} 分</span>
                      {p.reward > 0 && <span style={styles.coinTag}><Ico n="coin" size="1.1em" /> +{p.reward}</span>}
                    </div>
                    <div
                      className="battle-podium-grow"
                      style={{
                        ...styles.podiumBlock,
                        height: look.height,
                        backgroundColor: look.base,
                        boxShadow: `inset 0 12px 0 ${look.light}, inset 0 -8px 0 ${look.dark}`,
                        animationDelay: `${(2 - order) * 250}ms`,
                      }}
                    >
                      <span style={styles.podiumRank}>{p.rank}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {top5.length > 3 && (
              <ol style={styles.list}>
                {top5.slice(3).map(p => (
                  <li key={p.uid} style={styles.rankItem}>
                    <span style={styles.rankNum}>{p.rank}</span>
                    <BattleAvatar avatar={p.avatar} size={44} />
                    <span style={{ flex: 1 }}>
                      {p.name}
                      {mode === 'team' && p.team && <span style={{ ...styles.teamTag, backgroundColor: TEAM_COLORS[p.team] }}>{TEAM_LABELS[p.team]}</span>}
                    </span>
                    <span style={styles.score}>{p.score}</span>
                    {p.reward > 0 && <span style={styles.coinTag}><Ico n="coin" size="1.1em" /> +{p.reward}</span>}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      <section style={styles.section}>
        <h3 style={styles.heading}><Ico n="review" /> <TitleText text="錯題 Top 5（一起檢討）" /></h3>
        {wrongTop5.length === 0 ? <p><Ico n="party" /> 每一題都有人全對，沒有需要檢討的錯題！</p> : (
          <ol style={styles.list}>
            {wrongTop5.map((q, idx) => (
              <li key={q.questionId + '_' + idx} style={styles.wrongItem}>
                <div style={styles.wrongHead}>
                  <span style={styles.rankNum}>{idx + 1}</span>
                  <span style={styles.wrongRate}>{q.wrongRate}% 沒答對（{q.wrong}/{q.total} 人）</span>
                </div>
                <div style={styles.wrongQ}>{q.content || (q.hasImage ? '（圖片題）' : '（無題目文字）')}</div>
                <div style={styles.answer}><Ico n="correct" size="1.1em" /> 正確答案：{q.correctText}</div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};

const styles = {
  wrap: { display: 'flex', flexDirection: 'column', gap: '20px', textAlign: 'left' },
  section: { display: 'flex', flexDirection: 'column', gap: '10px' },
  heading: { fontSize: '1.5rem', margin: 0 },
  stage: { position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: '6px', padding: '28px 8px 0', overflow: 'hidden', borderBottom: '6px solid #4a4a4a' },
  spotlight: { position: 'absolute', left: '50%', top: '-40px', width: '340px', height: '340px', marginLeft: '-170px', background: 'radial-gradient(circle, rgba(236,213,143,0.75) 0%, rgba(236,213,143,0) 65%)', pointerEvents: 'none' },
  podiumSlot: { position: 'relative', flex: '1 1 0', maxWidth: '200px', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center' },
  podiumPerson: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', width: '100%', marginBottom: '8px', fontWeight: 'bold' },
  crown: { fontSize: '2rem', lineHeight: 1, marginBottom: '-6px' },
  avatarWrap: { position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  avatarShadow: { width: '70%', height: '8px', marginTop: '-4px', borderRadius: '50%', backgroundColor: 'rgba(74,74,74,0.25)' },
  namePlate: { maxWidth: '100%', padding: '3px 10px', backgroundColor: '#fff', border: '3px solid #4a4a4a', fontSize: '1.1rem', textAlign: 'center', wordBreak: 'break-all' },
  podiumScore: { fontSize: '1.05rem', color: '#6b6b6b', fontVariantNumeric: 'tabular-nums' },
  podiumBlock: { width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '18px', border: '4px solid #4a4a4a', borderBottom: 'none' },
  podiumRank: { fontSize: '2.6rem', fontWeight: 'bold', lineHeight: 1, color: '#fff', textShadow: '3px 0 #4a4a4a, -3px 0 #4a4a4a, 0 3px #4a4a4a, 0 -3px #4a4a4a' },
  rewardLine: { marginTop: '6px', fontSize: '1.4rem', color: '#a8893a' },
  paidBox: { padding: '12px 16px', fontSize: '1.2rem', fontWeight: 'bold', display: 'flex', flexDirection: 'column', gap: '4px' },
  paidRule: { fontSize: '0.95rem', fontWeight: 'normal', color: '#6b6b6b' },
  coinTag: { padding: '2px 8px', backgroundColor: '#fff6d8', border: '2px solid #a8893a', color: '#7a5f1e', fontWeight: 'bold', fontSize: '0.95rem', fontVariantNumeric: 'tabular-nums' },
  meBadge: { padding: '12px 16px', fontSize: '1.3rem', textAlign: 'center' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' },
  rankItem: { display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', backgroundColor: '#fff', border: '3px solid #4a4a4a', fontSize: '1.25rem', fontWeight: 'bold' },
  rankNum: { flexShrink: 0, width: '34px', height: '34px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#4a4a4a', color: '#f2efeb' },
  score: { fontVariantNumeric: 'tabular-nums' },
  teamTag: { marginLeft: '8px', padding: '2px 8px', fontSize: '0.9rem', color: '#fff', border: '2px solid #4a4a4a' },
  wrongItem: { padding: '12px 14px', backgroundColor: '#fff', border: '3px dashed #4a4a4a' },
  wrongHead: { display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', flexWrap: 'wrap' },
  wrongRate: { fontWeight: 'bold', color: '#b97a7a', fontSize: '1.15rem' },
  wrongQ: { fontSize: '1.25rem', fontWeight: 'bold', lineHeight: 1.45 },
  answer: { marginTop: '8px', padding: '6px 10px', backgroundColor: '#e6ecdf', border: '3px solid #4a4a4a', fontWeight: 'bold' },
};

export default BattleResults;
