import { TEAM_LABELS, TEAM_COLORS } from '../utils/battle';
import { BattleAvatar, TeamBattleBar } from './BattleVisuals';

const PODIUM_ORDER = [1, 0, 2]; // 頒獎台排法：第 2 名、第 1 名、第 3 名
const PODIUM_HEIGHT = [120, 84, 60];
const PODIUM_MEDAL = ['🥇', '🥈', '🥉'];

// 🌟 搶答對抗結算畫面（老師端與學生端共用）：紅藍勝負、前 5 名、錯題 Top 5
// me：學生端傳入自己的 { rank, score }，只有自己看得到自己的名次
const BattleResults = ({ results, me }) => {
  if (!results) return null;
  const { mode, top5 = [], teams, winner, wrongTop5 = [], playerCount = 0 } = results;

  return (
    <div style={styles.wrap}>
      {mode === 'team' && teams && (
        <section style={styles.section}>
          <h3 style={styles.heading}>{winner ? `🏆 ${TEAM_LABELS[winner]}獲勝！` : '🤝 雙方平手！'}</h3>
          <TeamBattleBar teams={teams} large />
        </section>
      )}

      {me && (
        <div className="pixel-badge" style={styles.meBadge}>
          你是第 {me.rank} 名（共 {playerCount} 人）・{me.score} 分
        </div>
      )}

      <section style={styles.section}>
        <h3 style={styles.heading}>🏅 前 5 名</h3>
        {top5.length === 0 ? <p>這場沒有人作答。</p> : (
          <>
            {/* 前三名站上頒獎台，頭像越醒目越有動力去換造型 */}
            <div style={styles.podium}>
              {PODIUM_ORDER.filter(i => top5[i]).map((i, order) => {
                const p = top5[i];
                return (
                  <div key={p.uid} className="battle-rise" style={{ ...styles.podiumSlot, animationDelay: `${(2 - order) * 250}ms` }}>
                    <span style={styles.medal}>{PODIUM_MEDAL[i]}</span>
                    <BattleAvatar avatar={p.avatar} size={i === 0 ? 84 : 64} team={mode === 'team' ? p.team : null} />
                    <span style={styles.podiumName}>{p.name}</span>
                    <span style={styles.score}>{p.score} 分</span>
                    <div style={{ ...styles.podiumBlock, height: PODIUM_HEIGHT[i] }}>{p.rank}</div>
                  </div>
                );
              })}
            </div>
            {top5.length > 3 && (
              <ol style={styles.list}>
                {top5.slice(3).map(p => (
                  <li key={p.uid} style={styles.rankItem}>
                    <span style={styles.rankNum}>{p.rank}</span>
                    <BattleAvatar avatar={p.avatar} size={40} team={mode === 'team' ? p.team : null} />
                    <span style={{ flex: 1 }}>
                      {p.name}
                      {mode === 'team' && p.team && <span style={{ ...styles.teamTag, backgroundColor: TEAM_COLORS[p.team] }}>{TEAM_LABELS[p.team]}</span>}
                    </span>
                    <span style={styles.score}>{p.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </section>

      <section style={styles.section}>
        <h3 style={styles.heading}>🧐 錯題 Top 5（一起檢討）</h3>
        {wrongTop5.length === 0 ? <p>🎉 每一題都有人全對，沒有需要檢討的錯題！</p> : (
          <ol style={styles.list}>
            {wrongTop5.map((q, idx) => (
              <li key={q.questionId + '_' + idx} style={styles.wrongItem}>
                <div style={styles.wrongHead}>
                  <span style={styles.rankNum}>{idx + 1}</span>
                  <span style={styles.wrongRate}>{q.wrongRate}% 沒答對（{q.wrong}/{q.total} 人）</span>
                </div>
                <div style={styles.wrongQ}>{q.content || (q.hasImage ? '（圖片題）' : '（無題目文字）')}</div>
                <div style={styles.answer}>✅ 正確答案：{q.correctText}</div>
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
  podium: { display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: '10px' },
  podiumSlot: { flex: '1 1 0', maxWidth: '180px', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', fontWeight: 'bold' },
  medal: { fontSize: '1.8rem', lineHeight: 1 },
  podiumName: { fontSize: '1.1rem', textAlign: 'center', wordBreak: 'break-all' },
  podiumBlock: { width: '100%', marginTop: '4px', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '8px', backgroundColor: '#d6b75a', border: '4px solid #4a4a4a', fontSize: '1.6rem' },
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
