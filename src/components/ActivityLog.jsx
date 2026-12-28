import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, orderBy, query, where, writeBatch, Timestamp, limit } from 'firebase/firestore';
import { db } from '../firebase';
import TitleText from './TitleText';
import PixelIcon from './PixelIcon';
import CoinAudit from './CoinAudit';
import { isZhongClassEmail } from '../utils/battle';
import { LOG_DAYS, LOG_TYPES } from '../utils/activityLog';

// 🌟 教師後台「異動紀錄」：登入、金幣加扣、購買，最新的在最上面；另一頁是「學生對帳」
// 可以依群組、學生、類型篩選；打開這頁時順手清掉超過 LOG_DAYS 天的舊紀錄
const RANGES = { 1: '今天', 7: '近 7 天', 30: '近 30 天', 90: '近 90 天' };
const GROUPS = { zhong: '五年忠班', others: '其他使用者', all: '全部' };
const PAGE = 200;
const TYPE_COLORS = { login: '#6e85b7', coins: '#8ca279', purchase: '#d6b75a' };
const WEEK = '日一二三四五六';

const dayStart = (daysAgo) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (daysAgo - 1));
  return d;
};

const fmtTime = (date) => {
  if (!date) return '…';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()}（${WEEK[date.getDay()]}）${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// 超過保留期限的舊紀錄：每次最多清 400 筆，下次打開再繼續
const cleanupOld = async () => {
  const cutoff = Timestamp.fromDate(dayStart(LOG_DAYS));
  const snap = await getDocs(query(collection(db, 'activity_logs'), where('at', '<', cutoff), limit(400)));
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach(d => batch.delete(d.ref));
  await batch.commit();
};

const ActivityLog = ({ styles }) => {
  const [view, setView] = useState('recent');
  return (
    <div className="pixel-card view-enter" style={styles.card}>
      <h3 style={styles.sectionTitle}><PixelIcon e="📋" /> <TitleText text="異動紀錄" /></h3>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        {[['recent', '最近紀錄'], ['audit', '學生對帳']].map(([k, label]) => (
          <button key={k} className={`pixel-btn ${view === k ? 'btn-yellow' : 'btn-gray'}`} style={{ minHeight: 44, padding: '4px 16px', fontSize: '1.1rem' }} aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>
        ))}
      </div>
      {view === 'audit' ? <CoinAudit styles={styles} /> : <RecentLogs styles={styles} />}
    </div>
  );
};

const RecentLogs = ({ styles }) => {
  const [range, setRange] = useState(7);
  const [group, setGroup] = useState('zhong');
  const [student, setStudent] = useState('all');
  const [type, setType] = useState('all');
  const [logs, setLogs] = useState(null);
  const [people, setPeople] = useState({ byId: {}, byEmail: {} });
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState('');

  useEffect(() => {
    cleanupOld().catch(err => console.warn('清除舊紀錄失敗', err));
    getDocs(collection(db, 'users')).then(snap => {
      const byId = {};
      const byEmail = {};
      snap.forEach(d => {
        const u = d.data();
        const person = { name: u.name || u.displayName || '未命名', email: u.email || '', seatNo: u.seatNo };
        byId[d.id] = person;
        if (u.email) byEmail[u.email.toLowerCase()] = person;
      });
      setPeople({ byId, byEmail });
    }).catch(err => console.error('讀取學生名單失敗', err));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const q = query(collection(db, 'activity_logs'), where('at', '>=', Timestamp.fromDate(dayStart(range))), orderBy('at', 'desc'));
    getDocs(q)
      .then(snap => {
        if (cancelled) return;
        setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setError('');
      })
      .catch(err => {
        console.error('讀取異動紀錄失敗', err);
        if (!cancelled) setError('紀錄讀取失敗，請重新整理再試一次。');
      });
    return () => { cancelled = true; };
  }, [range]);

  // 每筆紀錄對到學生：先用 uid，找不到再用 email（老師先建好、學生還沒登入搬資料的帳號）
  const rows = useMemo(() => (logs || []).map(l => {
    const person = people.byId[l.uid] || people.byEmail[(l.email || '').toLowerCase()];
    return { ...l, who: person?.name || l.email || '（已刪除的帳號）', email: l.email || person?.email || '', key: (l.email || person?.email || l.uid).toLowerCase() };
  }), [logs, people]);

  const inGroup = (r) => group === 'all' || (group === 'zhong') === isZhongClassEmail(r.email);
  const studentOptions = useMemo(() => {
    const seen = new Map();
    rows.filter(inGroup).forEach(r => { if (!seen.has(r.key)) seen.set(r.key, r.who); });
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, group]);

  const filtered = rows.filter(r => inGroup(r)
    && (student === 'all' || r.key === student)
    && (type === 'all' || r.type === type));
  const coinSum = filtered.reduce((s, r) => s + (r.type === 'login' ? 0 : r.delta || 0), 0);

  const select = (value, onChange, options, label) => (
    <label style={local.filter}>
      {label}
      <select style={local.select} value={value} onChange={(e) => { onChange(e.target.value); setShown(PAGE); }}>
        {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <p style={{ fontSize: '1.05rem', color: '#7f8c8d', marginTop: 0 }}>
        學生的登入時間、金幣加扣與購買，從 2026/12/22 開始記，保留一年。
      </p>

      <div style={local.filters}>
        {select(range, (v) => setRange(Number(v)), Object.entries(RANGES), '期間')}
        {select(group, (v) => { setGroup(v); setStudent('all'); }, Object.entries(GROUPS), '群組')}
        {select(student, setStudent, [['all', '全部學生'], ...studentOptions], '學生')}
        {select(type, setType, [['all', '全部類型'], ...Object.entries(LOG_TYPES)], '類型')}
      </div>

      {logs && (
        <div style={local.summary}>
          共 {filtered.length} 筆
          {type !== 'login' && <>・金幣合計 <b style={{ color: coinSum < 0 ? '#c0392b' : '#4a7a32' }}>{coinSum > 0 ? '+' : ''}{coinSum}</b></>}
        </div>
      )}
      {error && <div style={{ color: '#c0392b', fontWeight: 'bold' }}>{error}</div>}
      {!logs && !error && <div style={{ padding: '20px', textAlign: 'center' }}><PixelIcon e="⏳" /> 載入中...</div>}

      {logs && (
        <div style={{ overflowX: 'auto' }}>
          <table style={local.table}>
            <thead>
              <tr style={{ backgroundColor: '#6e85b7', color: '#fff', textAlign: 'left' }}>
                <th style={styles.th}>時間</th>
                <th style={styles.th}>學生</th>
                <th style={styles.th}>類型</th>
                <th style={styles.th}>金幣</th>
                <th style={styles.th}>內容</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, shown).map(r => (
                <tr key={r.id} style={{ borderBottom: '2px solid #ddd' }}>
                  <td style={{ ...local.td, whiteSpace: 'nowrap' }}>{fmtTime(r.at?.toDate?.())}</td>
                  <td style={{ ...local.td, fontWeight: 'bold', whiteSpace: 'nowrap' }}>{r.who}</td>
                  <td style={local.td}>
                    <span style={{ ...local.chip, backgroundColor: TYPE_COLORS[r.type] || '#999' }}>{LOG_TYPES[r.type] || r.type}</span>
                  </td>
                  <td style={{ ...local.td, fontWeight: 'bold', whiteSpace: 'nowrap', color: r.delta < 0 ? '#c0392b' : '#4a7a32' }}>
                    {r.type === 'login' ? '' : `${r.delta > 0 ? '+' : ''}${r.delta || 0}`}
                  </td>
                  <td style={local.td}>{r.reason}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan="5" style={{ padding: '20px', textAlign: 'center' }}>這段期間沒有符合的紀錄</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > shown && (
        <button className="pixel-btn btn-paper" style={{ width: '100%', marginTop: '12px', padding: '10px', fontSize: '1.1rem' }} onClick={() => setShown(s => s + PAGE)}>
          再顯示 {Math.min(PAGE, filtered.length - shown)} 筆（還有 {filtered.length - shown} 筆）
        </button>
      )}
    </>
  );
};

const local = {
  filters: { display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '12px' },
  filter: { display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', color: '#4a4a4a' },
  select: { padding: '8px', border: '3px solid #4a4a4a', borderRadius: '5px', fontSize: '1rem', maxWidth: '200px' },
  summary: { fontSize: '1.1rem', color: '#4a4a4a', marginBottom: '8px' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '1.05rem', backgroundColor: '#fff', border: '4px solid #4a4a4a' },
  td: { padding: '10px 12px', verticalAlign: 'top' },
  chip: { display: 'inline-block', padding: '2px 8px', color: '#fff', fontWeight: 'bold', fontSize: '0.95rem', whiteSpace: 'nowrap' },
};

export default ActivityLog;
