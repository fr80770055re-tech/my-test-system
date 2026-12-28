// 🌟 聊天室的超連結（純函式）：把一段文字切成「一般文字」和「連結」
// 老師貼的連結都可以點；學生貼的只有核可的網站可以點，其他照常顯示成文字
// 老師另外開放的網站存在 chat_board/links：{ hosts: ['youtube.com', ...] }

// 一開始就開放的網站（包含底下的子網站，例如 www.typs.tp.edu.tw 算 edu.tw）
export const DEFAULT_HOSTS = [
  'edu.tw', 'gov.tw', 'junyiacademy.org', 'moedict.tw', 'wikipedia.org', 'quizprojecttyp.web.app',
];

// 同一個網站的不同網址，開放一次就好
const SAME_SITE = { 'youtu.be': 'youtube.com', 'm.youtube.com': 'youtube.com' };

// 網址遇到空白、中文標點、引號就結束
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`，。、；：！？（）「」『』【】《》]+/gi;

const within = (host, list) => list.some(h => host === h || host.endsWith(`.${h}`));
export const isDefaultHost = (host) => within(host, DEFAULT_HOSTS);
export const isOpenHost = (host, extra = []) => isDefaultHost(host) || within(host, extra);

const parse = (raw) => {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    // 「https://edu.tw@壞網站」這種假裝成別的網站的寫法不當連結
    if (url.username || url.password || !url.hostname.includes('.')) return null;
    const host = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
    return { href: url.href, host: SAME_SITE[host] || host };
  } catch {
    return null;
  }
};

export const splitLinks = (text) => {
  const parts = [];
  let last = 0;
  for (const m of (text || '').matchAll(URL_RE)) {
    let raw = m[0].replace(/[.,!?;:~*]+$/, '');
    if (raw.endsWith(')') && !raw.includes('(')) raw = raw.replace(/\)+$/, '');
    const link = parse(raw);
    if (!link) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ text: raw, ...link });
    last = m.index + raw.length;
  }
  if (last < (text || '').length) parts.push({ text: text.slice(last) });
  return parts;
};

