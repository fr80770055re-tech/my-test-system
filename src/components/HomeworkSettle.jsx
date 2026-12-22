import { useEffect, useMemo, useState } from 'react';
import { collection, deleteField, doc, getDoc, getDocs, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { logInBatch } from '../utils/activityLog';
import TitleText from './TitleText';
import PixelIcon from './PixelIcon';
import {
  DEFAULT_HOMEWORK_REWARD, ledgerIdOf, parseSeat, planHomeworkSettlement, settleOne,
} from '../utils/homeworkRewards';

// =========================================================================
// 📒 作業金幣結算（教師後台）
// 讀「班級管理系統」的作業狀態 → 預覽這次每位學生要加／扣的金幣 → 老師確認後一次發放
// 發放紀錄存在 hw_ledger/{學生 email}，同一項作業不會重複發；狀態改回就在下次結算扣回
// =========================================================================

const loadHomeworkLink = () => import('../utils/homeworkLink'); // 用到時才載入作業系統的連線程式

const HomeworkSettle = ({ students, onClose }) => {
  const [stage, setStage] = useState('checking'); // checking → signin → loading → ready / error
  const [hwUser, setHwUser] = useState(null);
  const [homework, setHomework] = useState(null);
  const [ledgers, setLedgers] = useState({});
  const [amount, setAmount] = useState(DEFAULT_HOMEWORK_REWARD);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [result, setResult] = useState(null);
  const [showSeats, setShowSeats] = useState(false);

  const loadAll = async (user) => {
    setStage('loading');
    setError('');
    try {
      const { fetchHomework } = await loadHomeworkLink();
      const [hw, ledgerSnap, settingsSnap] = await Promise.all([
        fetchHomework(user.uid),
        getDocs(collection(db, 'hw_ledger')),
        getDoc(doc(db, 'settings', 'system')),
      ]);
      if (!hw.tasks && !hw.globalTaskData) {
        setError(`這個 Google 帳號（${user.email}）在班級管理系統沒有資料。請改用平常登入班級管理系統的帳號。`);
        setStage('error');
        return;
      }
      setHomework(hw);
      setLedgers(Object.fromEntries(ledgerSnap.docs.map(d => [d.id, d.data().paid || {}])));
      const reward = settingsSnap.exists() ? settingsSnap.data().homeworkReward : undefined;
      setAmount(Number.isFinite(reward) ? reward : DEFAULT_HOMEWORK_REWARD);
      setStage('ready');
    } catch (err) {
      console.error('讀取作業資料失敗', err);
      setError(err?.code === 'PERMISSION_DENIED' || /permission/i.test(err?.message || '')
        ? '班級管理系統拒絕讀取。請確認登入的是平常使用班級管理系統的 Google 帳號。'
        : `讀取失敗：${err?.message || err}`);
      setStage('error');
    }
  };

  // 打開時：這台電腦登入過作業系統就直接讀取，否則請老師按按鈕登入（彈出視窗必須由點擊觸發）
  useEffect(() => {
    let alive = true;
    loadHomeworkLink()
      .then(({ currentHomeworkUser }) => currentHomeworkUser())
      .then((user) => {
        if (!alive) return;
        if (user) { setHwUser(user); loadAll(user); } else setStage('signin');
      })
      .catch((err) => { if (alive) { setError(`無法連線班級管理系統：${err?.message || err}`); setStage('error'); } });
    return () => { alive = false; };
  }, []); // 只在打開時檢查一次

  const signIn = async () => {
    setError('');
    try {
      const { signInHomework } = await loadHomeworkLink();
      const user = await signInHomework();
      setHwUser(user);
      loadAll(user);
    } catch (err) {
      console.error('登入班級管理系統失敗', err);
      setError(err?.code === 'auth/unauthorized-domain'
        ? '班級管理系統的 Firebase 還沒允許這個網址登入：請到 typhomeworksystem 專案的 Authentication → 設定 → 授權網域，加入 quizprojecttyp.web.app。'
        : err?.code === 'auth/popup-closed-by-user' ? '登入視窗被關掉了，再按一次就好。' : `登入失敗：${err?.message || err}`);
    }
  };

  const switchAccount = async () => {
    const { signOutHomework } = await loadHomeworkLink();
    await signOutHomework();
    setHwUser(null); setHomework(null); setResult(null); setStage('signin');
  };

  const plan = useMemo(
    () => (homework ? planHomeworkSettlement({ homework, students, ledgers, amount }) : null),
    [homework, students, ledgers, amount],
  );

  const payTotal = plan ? plan.rows.reduce((s, r) => s + r.pays.reduce((a, p) => a + p.amount, 0), 0) : 0;
  const clawTotal = plan ? plan.rows.reduce((s, r) => s + r.claws.reduce((a, c) => a + c.amount, 0), 0) : 0;

  const confirmPay = async () => {
    if (!plan?.rows.length || paying) return;
    setPaying(true);
    setError('');
    try {
      const summary = await runTransaction(db, async (tx) => {
        const refs = plan.rows.map(r => ({
          user: doc(db, 'users', r.student.id),
          ledger: doc(db, 'hw_ledger', ledgerIdOf(r.student)),
        }));
        const snaps = await Promise.all(refs.flatMap(ref => [tx.get(ref.user), tx.get(ref.ledger)]));
        let added = 0, removed = 0, people = 0;
        plan.rows.forEach((row, i) => {
          const userSnap = snaps[i * 2];
          if (!userSnap.exists()) return; // 學生文件剛好被搬走或刪除，下次再結算
          const ledgerSnap = snaps[i * 2 + 1];
          const user = userSnap.data();
          const outcome = settleOne({
            row,
            coins: user.coins || 0,
            ledger: ledgerSnap.exists() ? ledgerSnap.data().paid || {} : {},
            notice: user.hwNotice,
          });
          if (!outcome) return;
          people++;
          if (outcome.delta > 0) added += outcome.delta; else removed -= outcome.delta;
          tx.set(refs[i].ledger, { paid: outcome.nextLedger, name: row.student.name || '', updatedAt: serverTimestamp() });
          tx.update(refs[i].user, { coins: outcome.newCoins, hwNotice: { ...outcome.notice, at: serverTimestamp() } });
          if (outcome.delta !== 0) logInBatch(tx, { uid: refs[i].user.id, email: user.email, type: 'coins', delta: outcome.delta, reason: `作業金幣：${outcome.reason}` });
        });
        return { added, removed, people };
      });
      setResult(summary);
      const ledgerSnap = await getDocs(collection(db, 'hw_ledger'));
      setLedgers(Object.fromEntries(ledgerSnap.docs.map(d => [d.id, d.data().paid || {}])));
    } catch (err) {
      console.error('作業金幣發放失敗', err);
      setError(`發放失敗，金幣沒有變動：${err?.message || err}`);
    }
    setPaying(false);
  };

  const saveSeat = async (student, value) => {
    const seat = parseSeat(value);
    if (String(seat || '') === String(parseSeat(student.seatNo) || '')) return;
    try {
      await updateDoc(doc(db, 'users', student.id), { seatNo: seat ?? deleteField() });
    } catch (err) {
      console.error('儲存座號失敗', err);
      alert('座號儲存失敗，請再試一次。');
    }
  };

  const seatCounts = useMemo(() => {
    const m = new Map();
    students.forEach(s => { const n = parseSeat(s.seatNo); if (n) m.set(n, (m.get(n) || 0) + 1); });
    return m;
  }, [students]);
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => (parseSeat(a.seatNo) || 999) - (parseSeat(b.seatNo) || 999)),
    [students],
  );

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div className="pixel-card pixel-dialog" style={styles.panel} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="作業金幣結算">
        <div style={styles.head}>
          <h3 style={styles.title}><PixelIcon e="📒" /> <TitleText text="作業金幣結算" /></h3>
          <button className="pixel-btn btn-gray" style={styles.smallBtn} onClick={onClose}><TitleText text="關閉" /></button>
        </div>

        <p style={styles.rule}>
          規則：作業系統標成「完成」的作業，每項 <strong>{amount}</strong> 金幣（到「系統設定」修改）。發過的作業如果改回未完成，會扣回（扣到 0 為止）；從清單刪掉的作業不扣。
        </p>

        {/* 座號設定：結算靠座號對上作業系統 */}
        <div className="pixel-box" style={styles.section}>
          <button className="pixel-btn btn-ghost" style={styles.smallBtn} onClick={() => setShowSeats(v => !v)} aria-expanded={showSeats}>
            <PixelIcon e="🪪" /> <TitleText text="座號設定" />（{students.filter(s => parseSeat(s.seatNo)).length} / {students.length} 人已設定）{showSeats ? ' ▲' : ' ▼'}
          </button>
          {showSeats && (
            <div style={styles.seatGrid}>
              {sortedStudents.map(s => {
                const seat = parseSeat(s.seatNo);
                const dup = seat && seatCounts.get(seat) > 1;
                return (
                  <label key={s.id} style={styles.seatItem}>
                    <span style={styles.seatName}>{s.name || s.email}</span>
                    <input
                      key={`${s.id}-${s.seatNo ?? ''}`}
                      type="number" min="1" inputMode="numeric"
                      defaultValue={seat || ''}
                      onBlur={e => saveSeat(s, e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      style={{ ...styles.seatInput, borderColor: dup ? '#b94a4a' : '#4a4a4a' }}
                      aria-label={`${s.name || s.email} 的座號`}
                      aria-invalid={dup || undefined}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {stage === 'checking' && <p><PixelIcon e="⏳" /> 檢查班級管理系統的登入狀態…</p>}
        {stage === 'loading' && <p><PixelIcon e="⏳" /> 讀取作業資料中…</p>}
        {stage === 'signin' && (
          <div style={styles.section}>
            <p style={{ margin: '0 0 10px' }}>第一次使用要登入班級管理系統（用平常登入班級管理系統的 Google 帳號），之後這台電腦會記住。</p>
            <button className="pixel-btn btn-blue" style={styles.bigBtn} onClick={signIn}><PixelIcon e="🔗" /> <TitleText text="連接作業系統" /></button>
          </div>
        )}
        {error && <div role="alert" style={styles.error}>{error}</div>}
        {stage === 'error' && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {hwUser && <button className="pixel-btn btn-blue" style={styles.smallBtn} onClick={() => loadAll(hwUser)}><PixelIcon e="🔄" /> <TitleText text="重新讀取" /></button>}
            <button className="pixel-btn btn-ghost" style={styles.smallBtn} onClick={switchAccount}><TitleText text="換帳號" /></button>
          </div>
        )}

        {stage === 'ready' && plan && (
          <>
            <div style={styles.statusLine}>
              <span>已連接：{hwUser?.email}・作業 {plan.tasks.length} 項・{plan.studentCount} 個座號</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="pixel-btn btn-ghost" style={styles.smallBtn} onClick={() => { setResult(null); loadAll(hwUser); }}><PixelIcon e="🔄" /> <TitleText text="重新讀取" /></button>
                <button className="pixel-btn btn-ghost" style={styles.smallBtn} onClick={switchAccount}><TitleText text="換帳號" /></button>
              </span>
            </div>

            {(plan.noSeat.length > 0 || plan.duplicates.length > 0 || plan.outOfRange.length > 0 || plan.unmatchedSeats.length > 0) && (
              <div className="pixel-box" style={styles.warn}>
                {plan.duplicates.length > 0 && <div><PixelIcon e="⚠️" /> 座號重複，這些人這次不發：{plan.duplicates.map(d => `${d.seat} 號（${d.students.map(s => s.name).join('、')}）`).join('；')}</div>}
                {plan.noSeat.length > 0 && <div><PixelIcon e="⚠️" /> 還沒設座號，這次不發：{plan.noSeat.map(s => s.name || s.email).join('、')}</div>}
                {plan.outOfRange.length > 0 && <div><PixelIcon e="⚠️" /> 座號超過作業系統的人數（{plan.studentCount}）：{plan.outOfRange.map(o => `${o.student.name} ${o.seat} 號`).join('、')}</div>}
                {plan.unmatchedSeats.length > 0 && <div>ℹ️ 作業系統的這些座號沒有對應的帳號：{plan.unmatchedSeats.join('、')}</div>}
              </div>
            )}

            {result && (
              <div role="status" className="pixel-box" style={styles.done}>
                <PixelIcon e="✅" /> 發放完成：{result.people} 位學生，加 {result.added} 金幣{result.removed ? `、扣回 ${result.removed} 金幣` : ''}。學生下次打開主頁會看到提示。
              </div>
            )}

            {plan.rows.length === 0 ? (
              <p style={{ fontSize: '1.2rem' }}><PixelIcon e="🎉" /> 目前沒有要發或要扣的金幣，都結算過了。</p>
            ) : (
              <>
                <p style={{ fontSize: '1.2rem', margin: '12px 0' }}>
                  這次：
                  {payTotal > 0 && <><strong>{plan.rows.filter(r => r.pays.length).length}</strong> 人發放 <strong>+{payTotal}</strong></>}
                  {payTotal > 0 && clawTotal > 0 && '，'}
                  {clawTotal > 0 && <><strong>{plan.rows.filter(r => r.claws.length).length}</strong> 人扣回 <strong>−{clawTotal}</strong>（扣到 0 為止）</>}
                </p>
                <div style={styles.tableWrap}>
                  <table style={styles.table}>
                    <thead>
                      <tr><th style={styles.th}>座號</th><th style={styles.th}>姓名</th><th style={styles.th}>發放</th><th style={styles.th}>扣回</th><th style={styles.th}>合計</th></tr>
                    </thead>
                    <tbody>
                      {plan.rows.map(r => {
                        const net = r.pays.reduce((s, p) => s + p.amount, 0) - r.claws.reduce((s, c) => s + c.amount, 0);
                        return (
                          <tr key={r.student.id}>
                            <td style={styles.td}>{r.seat}</td>
                            <td style={styles.td}>{r.student.name}</td>
                            <td style={styles.td}>{r.pays.map(p => p.name).join('、')}</td>
                            <td style={{ ...styles.td, color: '#a33' }}>{r.claws.map(c => `${c.name}（−${c.amount}）`).join('、')}</td>
                            <td style={{ ...styles.td, fontWeight: 'bold', whiteSpace: 'nowrap' }}>{net > 0 ? `+${net}` : net}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <button className="pixel-btn btn-green" style={{ ...styles.bigBtn, marginTop: 16 }} onClick={confirmPay} disabled={paying}>
                  {paying ? <><PixelIcon e="⏳" /> <TitleText text="發放中..." /></> : <><PixelIcon e="✅" /> <TitleText text="確認發放" /></>}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const styles = {
  overlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 2000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '24px 16px', overflowY: 'auto' },
  panel: { width: '100%', maxWidth: '900px', padding: '24px', backgroundColor: '#f2efeb', color: '#4a4a4a', fontFamily: 'var(--app-font)' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderBottom: '2px dashed #4a4a4a', paddingBottom: 10, marginBottom: 12 },
  title: { margin: 0, fontSize: '1.8rem' },
  rule: { margin: '0 0 14px', lineHeight: 1.6 },
  section: { padding: '12px', marginBottom: '14px' },
  seatGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '8px', marginTop: '12px' },
  seatItem: { display: 'flex', alignItems: 'center', gap: 8, backgroundColor: '#fff', border: '2px solid #4a4a4a', padding: '4px 8px' },
  seatName: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  seatInput: { width: '64px', fontSize: '1.1rem', padding: '4px 6px', border: '3px solid #4a4a4a', fontFamily: 'inherit' },
  statusLine: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  warn: { padding: '10px 12px', backgroundColor: '#fdf6e3', lineHeight: 1.7, marginBottom: 12 },
  done: { padding: '10px 12px', backgroundColor: '#e6ecdf', marginBottom: 12, fontSize: '1.1rem' },
  error: { padding: '10px 12px', backgroundColor: '#f6dcdc', border: '3px solid #b94a4a', marginBottom: 12, lineHeight: 1.6 },
  tableWrap: { overflowX: 'auto', border: '3px solid #4a4a4a', backgroundColor: '#fff' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '1.05rem' },
  th: { textAlign: 'left', padding: '8px', borderBottom: '3px solid #4a4a4a', backgroundColor: '#dcdfdc', whiteSpace: 'nowrap' },
  td: { padding: '8px', borderBottom: '1px solid #ccc', verticalAlign: 'top' },
  smallBtn: { padding: '6px 12px', fontSize: '1rem' },
  bigBtn: { width: '100%', minHeight: '56px', fontSize: '1.3rem' },
};

export default HomeworkSettle;
