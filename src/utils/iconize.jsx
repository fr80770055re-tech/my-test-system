import { Fragment } from 'react';
import PixelIcon from '../components/PixelIcon';
import { PIXEL_ICONS } from '../data/pixelIcons';

// 文字裡的 emoji 換成圖示（給存在變數、提示訊息裡的文字用）：iconize('🎉 答對了') → [<img/>, ' 答對了']
const EMOJI_RE = new RegExp(
  `(${Object.keys(PIXEL_ICONS).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
  'u',
);
const EMOJI_SPLIT = new RegExp(EMOJI_RE.source, 'gu');

export const iconize = (text) => {
  if (typeof text !== 'string' || !EMOJI_RE.test(text)) return text;
  return text.split(EMOJI_SPLIT).map((part, i) => (
    i % 2 ? <PixelIcon key={i} e={part} /> : <Fragment key={i}>{part}</Fragment>
  ));
};
