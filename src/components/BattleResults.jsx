import { TEAM_LABELS, TEAM_COLORS } from '../utils/battle';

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
          <div style={styles.teamRow}>
            {['red', 'blue'].map(team => (
              <div key={team} style={{ ...styles.teamBox, backgroundColor: TEAM_COLORS[team], outline: winner === team ? '4px dashed #d6b75a' : 'none' }}>
                <div style={styles.teamName}>{TEAM_LABELS[team]}（{teams[team].count} 人）</div>
                <div style={styles.teamScore}>{teams[team].avg}</div>
                <div>平均分</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {me && (
        <div className="pixel-badge" style={styles.meBadge}>
          你是第 {me.rank} 名（共 {playerCount} 人）・{me.score} 分
        </div>
      )}

      <section style={styles.section}>
        <h3 style={styles.heading}>🥇 前 5 名</h3>
        {top5.length === 0 ? <p>這場沒有人作答。</p> : (
          <ol style={styles.list}>
            {top5.map(p => (
              <li key={p.uid} style={styles.rankItem}>
                <span style={styles.rankNum}>{p.rank}</span>
                <span style={{ flex: 1 }}>
                  {p.name}
                  {mode === 'team' && p.team && <span style={{ ...styles.teamTag, backgroundColor: TEAM_COLORS[p.team] }}>{TEAM_LABELS[p.team]}</span>}
                </span>
                <span style={styles.score}>{p.score}</span>
              </li>
            ))}
          </ol>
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
  teamRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' },
  teamBox: { padding: '14px', border: '4px solid #4a4a4a', color: '#fff', textAlign: 'center', fontWeight: 'bold', textShadow: '1px 0 #4a4a4a, -1px 0 #4a4a4a, 0 1px #4a4a4a, 0 -1px #4a4a4a' },
  teamName: { fontSize: '1.2rem' },
  teamScore: { fontSize: '2.4rem', lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' },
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
