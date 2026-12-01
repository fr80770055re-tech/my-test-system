// =========================================================================
// 🔗 連到「班級管理系統」(typhomework-system) 的 Firebase 專案，只讀取作業清單與繳交狀態
// 兩個網站是不同的 Firebase 專案，所以這裡另外開一個 app，並請老師用同一個 Google 帳號登入一次
// 只讀 tasks／taskDates／globalTaskData／studentCount，不讀密碼、成績、輔導記事
// =========================================================================
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from 'firebase/auth';
import { getDatabase, ref, get, onValue } from 'firebase/database';

const HOMEWORK_CONFIG = {
  apiKey: 'AIzaSyB2jePwSyZH8xEux6mPc-LlYXoF7xJruIo',
  authDomain: 'typhomeworksystem.firebaseapp.com',
  projectId: 'typhomeworksystem',
  databaseURL: 'https://typhomeworksystem-default-rtdb.firebaseio.com',
  appId: '1:563125021119:web:169219a4e42e3936aa990a',
};

let app = null;
const hwApp = () => (app ||= initializeApp(HOMEWORK_CONFIG, 'homework'));
const hwAuth = () => getAuth(hwApp());

// 等登入狀態恢復（登入過一次之後，這台電腦會記住）
export const currentHomeworkUser = () => new Promise((resolve) => {
  const unsub = onAuthStateChanged(hwAuth(), (u) => { unsub(); resolve(u); });
});

export const signInHomework = async () => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await signInWithPopup(hwAuth(), provider);
  return user;
};

export const signOutHomework = () => signOut(hwAuth());

const HOMEWORK_KEYS = ['tasks', 'taskDates', 'globalTaskData', 'studentCount'];

// 持續追蹤登入狀態（老師在結算視窗登入或切換帳號後，提示也跟著更新）；回傳取消函式
export const watchHomeworkUser = (cb) => onAuthStateChanged(hwAuth(), cb);

// 持續追蹤作業清單與繳交狀態，有變動就呼叫 cb；回傳取消函式
export const watchHomework = (uid, cb, onError) => {
  const db = getDatabase(hwApp());
  const data = {};
  const unsubs = HOMEWORK_KEYS.map(k => onValue(ref(db, `users/${uid}/${k}`), (snap) => {
    data[k] = snap.val();
    if (HOMEWORK_KEYS.every(key => key in data)) cb({ ...data });
  }, onError));
  return () => unsubs.forEach(u => u());
};

export const fetchHomework = async (uid) => {
  const db = getDatabase(hwApp());
  const keys = HOMEWORK_KEYS;
  const values = await Promise.all(keys.map(k => get(ref(db, `users/${uid}/${k}`)).then(s => s.val())));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
};
