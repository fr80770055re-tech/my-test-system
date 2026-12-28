import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import PixelIcon from './PixelIcon';
import { isZhongClassEmail } from '../utils/battle';
import { isDemoEmail } from '../utils/demoAccount';
import { ledgerIdOf } from '../utils/homeworkRewards';
import { buildAudit, totalsOf, isLateNight } from '../utils/coinAudit';

// 🌟 教師後台「學生對帳」：全班總獲得金額，點一位學生看完整的來源、購物與使用時間
const KINDS = { all: '全部', coins: '金幣', purchase: '購物', access: '登入與使用' };
const CHIPS = { coins: ['金幣', '#8ca279'], purchase: ['購買', '#d6b75a'], login: ['登入', '#6e85b7'], use: ['使用', '#8a7ca8'] };
const PAGE = 100;

const pad = (n) => String(n).padStart(2, '0');
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const day = (d) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`;
const signed = (n) => `${n > 0 ? '+' : ''}${n}`;

const CoinAudit = ({ styles }) => {
  const [users, setUsers] = useState(null);
  const [group, setGroup] = useState('zhong');
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getDocs(collection(db, 'users'))
      .then(snap => setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch((err) => { console.error('讀取學生名單失敗', err); setError('學生名單讀取失敗，請重新整理再試一次。'); });
  }, []);

  const rows = useMemo(() => (users || [])
    .filter(u => !isDemoEmail(u.email) && (group === 'all' || (group === 'zhong') === isZhongClassEmail(u.email)))
    .map(u => ({ user: u, name: u.name || u.displayName || '未命名', ...totalsOf(u) }))
    .sort((a, b) => b.earned - a.earned), [users, group]);

  if (picked) return <StudentAudit key={picked.id} user={picked} onBack={() => setPicked(null)} />;

  return (
    <>
      <p style={local.lead}>總獲得＝現有金幣＋買東西花掉的。老師扣分和作業收回的不算在內。點學生的名字看明細。</p>
      <label style={local.filter}>群組
        <select style={local.select} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="zhong">五年忠班</option><option value="others">其他使用者</option><option value="all">全部</option>
        </select>
      </label>
      {error && <p role="alert" style={local.bad}>{error}</p>}
      {!users && !error && <p style={{ textAlign: 'center' }}><PixelIcon e="⏳" /> 載入中...</p>}
      {users && (
        <div style={{ overflowX: 'auto' }}>
          <table style={local.table}>
            <thead><tr style={local.head}><th style={styles.th}>學生</th><th style={styles.th}>總獲得</th><th style={styles.th}>已花掉</th><th style={styles.th}>現有</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.user.id} style={local.row}>
                  <td style={local.td}><button style={local.nameBtn} onClick={() => setPicked(r.user)}>{r.name}</button></td>
                  <td style={{ ...local.td, fontWeight: 'bold' }}>{r.earned}</td>
                  <td style={local.td}>{r.spent}</td>
                  <td style={local.td}>{r.coins}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan="4" style={{ padding: 20, textAlign: 'center' }}>這個群組沒有學生</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
};

const byField = async (name, field, value) => (await getDocs(query(collection(db, name), where(field, '==', value)))).docs;

const loadAudit = async (picked) => {
  const uid = picked.id;
  const email = picked.email || '';
  const loadBattles = async () => {
    const ended = await byField('battles', 'status', 'ended');
    const mine = await Promise.all(ended.map(async (b) => {
      const p = await getDoc(doc(db, 'battles', b.id, 'players', uid));
      return p.exists() ? { at: b.data().endedAt, rank: p.data().rank, coins: p.data().reward?.total || 0 } : null;
    }));
    return mine.filter(Boolean);
  };
  // 學生第一次登入前，老師加扣分記在舊的文件 id 上，所以用 uid 和 email 各查一次再合併
  const loadLogs = async () => {
    const found = await Promise.all([
      byField('activity_logs', 'uid', uid),
      ...[...new Set([email, email.toLowerCase()])].filter(Boolean).map(e => byField('activity_logs', 'email', e)),
    ]);
    return [...new Map(found.flat().map(d => [d.id, d.data()])).values()];
  };
  const [user, sessions, battles, ledger, logs, answers] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    byField('quiz_sessions', 'userId', uid),
    loadBattles(),
    getDoc(doc(db, 'hw_ledger', ledgerIdOf(picked))),
    loadLogs(),
    byField('quiz_logs', 'userId', uid),
  ]);
  return buildAudit({
    user: user.exists() ? user.data() : picked,
    sessions: sessions.map(d => d.data()),
    battles,
    ledger: ledger.exists() ? ledger.data().paid || {} : {},
    logs,
    answers: answers.map(d => d.data()),
  });
};

const StudentAudit = ({ user, onBack }) => {
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const userRef = useRef(user);

  useEffect(() => {
    let alive = true;
    loadAudit(userRef.current)
      .then((a) => { if (alive) setAudit(a); })
      .catch((err) => { console.error('對帳資料讀取失敗', err); if (alive) setError('資料讀取失敗，請返回後再試一次。'); });
    return () => { alive = false; };
  }, []);

  const events = (audit?.timeline || []).filter(e => kind === 'all' || e.kind === kind || (kind === 'access' && (e.kind === 'login' || e.kind === 'use')));

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <button className="pixel-btn btn-gray" style={{ minHeight: 44, padding: '4px 12px' }} onClick={onBack} aria-label="返回學生名單"><PixelIcon e="⬅" /></button>
        <b style={{ fontSize: '1.4rem' }}>{user.name || user.displayName || '未命名'}</b>
      </div>
      {error && <p role="alert" style={local.bad}>{error}</p>}
      {!audit && !error && <p style={{ textAlign: 'center' }}><PixelIcon e="⏳" /> 整理紀錄中...</p>}
      {audit && (
        <>
          <p style={local.big}>總獲得 <b>{audit.earned}</b> ＝ 現有 {audit.coins} ＋ 花掉 {audit.spent}</p>
          <div style={{ ...local.verdict, ...(audit.diff < 0 ? local.verdictBad : {}) }}>
            {audit.diff < 0
              ? <><b>至少少了 {-audit.diff} 金幣。</b>查得到的收入是 {audit.known}，比總獲得還多。可能是 12/22 前被老師扣分、存檔時被蓋掉，或其他原因，紀錄看不出是哪一種。</>
              : <><b>有 {audit.diff} 金幣查不到來源。</b>多半是 12/22 前的老師加分、識字和乘法遊戲，當時沒有留紀錄。這不代表沒有短少，只是從帳面看不出來。</>}
          </div>

          <h4 style={local.h4}>查得到的收入</h4>
          <table style={local.table}><tbody>
            {audit.sources.map(s => (
              <tr key={s.label} style={local.row}>
                <td style={local.td}>{s.label}</td><td style={{ ...local.td, fontWeight: 'bold' }}>{signed(s.amount)}</td><td style={{ ...local.td, color: '#6b6b6b' }}>{s.note}</td>
              </tr>
            ))}
          </tbody></table>

          <h4 style={local.h4}>買過的東西（{audit.purchases.length} 件，照購買順序）</h4>
          <p style={local.lead}>請學生看有沒有不是自己買的。</p>
          {audit.purchases.length === 0 ? <p>沒有買過東西。</p> : (
            <table style={local.table}><tbody>
              {audit.purchases.map((p, i) => (
                <tr key={p.id} style={local.row}>
                  <td style={local.td}>{i + 1}</td><td style={{ ...local.td, fontWeight: 'bold' }}>{p.name}</td><td style={local.td}>{p.price} 金幣</td>
                  <td style={{ ...local.td, color: '#6b6b6b' }}>{p.at ? `${day(p.at)} ${clock(p.at)}` : '沒有記到時間'}</td>
                </tr>
              ))}
            </tbody></table>
          )}

          <h4 style={local.h4}>時間紀錄</h4>
          <p style={local.lead}>登入時間從 2026/12/22 開始記。更早的只能從作答時間看出帳號有人在用，看不出是誰或哪台裝置。</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {Object.entries(KINDS).map(([k, label]) => (
              <button key={k} className={`pixel-btn ${kind === k ? 'btn-yellow' : 'btn-paper'}`} style={{ minHeight: 44, padding: '4px 12px' }} aria-pressed={kind === k} onClick={() => { setKind(k); setShown(PAGE); }}>{label}</button>
            ))}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={local.table}><tbody>
              {events.slice(0, shown).map((e, i) => (
                <tr key={i} style={local.row}>
                  <td style={{ ...local.td, whiteSpace: 'nowrap' }}>
                    {day(e.at)} {e.from && clock(e.from) !== clock(e.at) ? `${clock(e.from)}～${clock(e.at)}` : clock(e.at)}
                    {(isLateNight(e.at) || (e.from && isLateNight(e.from))) && <span style={local.late}>深夜</span>}
                  </td>
                  <td style={local.td}><span style={{ ...local.chip, backgroundColor: CHIPS[e.kind]?.[1] || '#999' }}>{CHIPS[e.kind]?.[0] || e.kind}</span></td>
                  <td style={{ ...local.td, fontWeight: 'bold', color: e.delta < 0 ? '#c0392b' : '#4a7a32' }}>{e.kind === 'login' || e.kind === 'use' ? '' : signed(e.delta)}</td>
                  <td style={local.td}>{e.text}</td>
                </tr>
              ))}
              {events.length === 0 && <tr><td style={{ padding: 20, textAlign: 'center' }}>沒有符合的紀錄</td></tr>}
            </tbody></table>
          </div>
          {events.length > shown && <button className="pixel-btn btn-paper" style={{ width: '100%', marginTop: 12, minHeight: 44 }} onClick={() => setShown(s => s + PAGE)}>再顯示一些（還有 {events.length - shown} 筆）</button>}
        </>
      )}
    </>
  );
};

const local = {
  lead: { fontSize: '1.05rem', color: '#6b6b6b', margin: '0 0 10px' },
  filter: { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 'bold', marginBottom: 12 },
  select: { padding: 8, border: '3px solid #4a4a4a', fontSize: '1rem' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '1.05rem', backgroundColor: '#fff', border: '4px solid #4a4a4a' },
  head: { backgroundColor: '#6e85b7', color: '#fff', textAlign: 'left' },
  row: { borderBottom: '2px solid #ddd' },
  td: { padding: '8px 12px', verticalAlign: 'top' },
  nameBtn: { minHeight: 36, padding: 0, border: 'none', background: 'transparent', color: '#1f4e9e', textDecoration: 'underline', fontSize: '1.05rem', fontWeight: 'bold', fontFamily: 'inherit', cursor: 'pointer' },
  big: { fontSize: '1.3rem', margin: '0 0 10px' },
  verdict: { padding: '10px 12px', border: '3px solid #4a4a4a', backgroundColor: '#fffbe6', lineHeight: 1.5 },
  verdictBad: { backgroundColor: '#fcebeb' },
  h4: { fontSize: '1.2rem', margin: '20px 0 8px' },
  chip: { display: 'inline-block', padding: '2px 8px', color: '#fff', fontWeight: 'bold', fontSize: '0.95rem', whiteSpace: 'nowrap' },
  late: { marginLeft: 8, padding: '1px 6px', backgroundColor: '#4a4a4a', color: '#fff', fontSize: '0.85rem' },
  bad: { color: '#c0392b', fontWeight: 'bold' },
};

export default CoinAudit;
