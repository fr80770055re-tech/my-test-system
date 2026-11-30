import { TITLE_IMAGES } from '../data/titleImages';

// 🌟 標題文字：有做好的 chalkdayfont 標題圖就顯示圖片，沒有就照常顯示文字。
// 圖片當成遮罩、顏色用 currentColor，所以標題原本設定的文字顏色照樣有效；螢幕閱讀器讀得到 aria-label。
const TitleText = ({ text }) => {
  const img = TITLE_IMAGES[text];
  if (!img) return text;
  const mask = `url(${img.src}) no-repeat left center / contain`;
  return (
    <span
      role="img"
      aria-label={text}
      style={{
        display: 'inline-block',
        height: '1.15em',
        width: `${(1.15 * img.ratio).toFixed(3)}em`,
        maxWidth: '100%',
        verticalAlign: '-0.2em',
        backgroundColor: 'currentColor',
        WebkitMask: mask,
        mask,
      }}
    />
  );
};

export default TitleText;
