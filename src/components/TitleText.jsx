import { TITLE_IMAGES } from '../data/titleImages';

// 🌟 標題／按鈕文字：有做好的 chalkdayfont 圖片就顯示圖片，沒有就照常顯示文字。
// 圖片當成遮罩、顏色用 currentColor，所以原本設定的文字顏色照樣有效；螢幕閱讀器讀得到 aria-label。
// 外層 .chalk-text 是給 CSS 加描邊用的（濾鏡要加在遮罩外面一層，否則描邊會被遮罩切掉）。
const TitleText = ({ text }) => {
  const img = TITLE_IMAGES[text];
  if (!img) return text;
  const mask = `url(${img.src}) no-repeat left center / contain`;
  return (
    <span
      className="chalk-text"
      role="img"
      aria-label={text}
      style={{
        display: 'inline-block',
        height: '1.15em',
        width: `${(1.15 * img.ratio).toFixed(3)}em`,
        maxWidth: '100%',
        verticalAlign: '-0.2em',
      }}
    >
      <span style={{ display: 'block', width: '100%', height: '100%', backgroundColor: 'currentColor', WebkitMask: mask, mask }} />
    </span>
  );
};

export default TitleText;
