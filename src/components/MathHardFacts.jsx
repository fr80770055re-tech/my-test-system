import { useMemo, useState } from 'react';
import TitleText from './TitleText';
import PixelIcon from './PixelIcon';
import { isZhongClassEmail } from '../utils/battle';
import { hardestFacts, factLevel, parseFact } from '../utils/mathFacts';

// 🌟 教師端「數據分析」：乘法打怪裡全班最卡的前 10 題（錯誤率高的在前，一樣就比平均秒數）
// 資料來自每個學生 users 文件的 mathFacts（每題這場第一次作答才算）
const GROUPS = { zhong: '五年忠班', others: '其他使用者', all: '全部' };

const MathHardFacts = ({ users, styles }) => {
  const [group, setGroup] = useState('zhong');
  const rows = useMemo(() => {
    const picked = users.filter(u => group === 'all' || (group === 'zhong') === isZhongClassEmail(u.email));
    return hardestFacts(picked);
  }, [users, group]);

  return (
    <div className="pixel-card" style={styles.card}>
      <h3 style={styles.sectionTitle}><PixelIcon e="🧮" /> <TitleText text="乘法卡關排行榜" /></h3>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ fontSize: '1.1rem', color: '#7f8c8d', margin: 0 }}>
          乘法打怪中，全班答錯最多、答最慢的 10 題（7×8 和 8×7 算同一題，至少 3 人次作答才列入）。
        </p>
        <select
          style={{ padding: '8px', border: '3px solid #4a4a4a', borderRadius: '5px' }}
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          aria-label="篩選學生群組"
        >
          {Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '10px', fontSize: '1.2rem', backgroundColor: '#fff', border: '4px solid #4a4a4a' }}>
        <thead>
          <tr style={{ backgroundColor: '#6e85b7', color: '#fff', textAlign: 'left' }}>
            <th style={styles.th}>題目</th>
            <th style={styles.th}>關卡</th>
            <th style={styles.th}>作答人次</th>
            <th style={styles.th}>錯誤率</th>
            <th style={styles.th}>平均秒數</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const [a, b] = parseFact(r.key);
            const rate = Math.round(r.wrongRate * 100);
            return (
              <tr key={r.key} style={{ borderBottom: '2px solid #ccc', backgroundColor: rate > 30 ? '#fcebeb' : '#fff' }}>
                <td style={{ ...styles.td, fontWeight: 'bold', whiteSpace: 'nowrap' }}>{a} × {b} = {a * b}</td>
                <td style={styles.td}>{factLevel(r.key) === 'advanced' ? '進階' : '九九'}</td>
                <td style={styles.td}>{r.n}（{r.kids} 人）</td>
                <td style={styles.td}>
                  <span style={{ color: rate > 30 ? '#c0392b' : '#4a4a4a', fontWeight: 'bold' }}>{rate}%</span>
                </td>
                <td style={styles.td}>{r.avgSec.toFixed(1)} 秒</td>
              </tr>
            );
          })}
          {rows.length === 0 && (
            <tr><td colSpan="5" style={{ padding: '20px', textAlign: 'center' }}>還沒有足夠的乘法打怪紀錄</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default MathHardFacts;
