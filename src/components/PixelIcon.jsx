import { PIXEL_ICONS } from '../data/pixelIcons';

// 🎨 把 emoji 換成 DOTOWN 像素小圖（對照表在 src/data/pixelIcons.js）
// 圖示只是裝飾（旁邊都有文字），所以 alt 留空；對照表沒有的 emoji 照原樣顯示
const PixelIcon = ({ e, size = '1.15em' }) => {
  const icon = PIXEL_ICONS[e];
  if (!icon) return e;
  return (
    <img
      className="pixel-icon"
      src={icon.src}
      alt=""
      aria-hidden="true"
      draggable="false"
      style={{
        height: size,
        width: 'auto',
        maxWidth: `calc(${size} * 1.8)`,
        objectFit: 'contain',
        imageRendering: 'pixelated',
        verticalAlign: '-0.2em',
        transform: icon.rotate ? `rotate(${icon.rotate}deg)` : undefined,
        margin: icon.rotate ? '0 0.22em' : undefined, // 轉 90 度後變寬，左右留空避免壓到文字
      }}
    />
  );
};

export default PixelIcon;
