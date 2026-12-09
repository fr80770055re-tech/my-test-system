// 🌟 示範帳號：Email 開頭是 typt143 的帳號，金幣顯示 ∞，買東西不扣金幣（給老師展示用）
export const DEMO_EMAIL_PREFIX = 'typt143';
export const isDemoEmail = (email) => (email || '').toLowerCase().startsWith(DEMO_EMAIL_PREFIX);
