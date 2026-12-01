// ❗ 像素風格驚嘆號（像遊戲角色頭上的任務提示），掛在按鈕右上角
// 父元素要有 position: relative；動畫在 index.css 的 .pixel-alert
const PixelAlert = () => (
  <svg className="pixel-alert" width="20" height="48" viewBox="0 0 5 12" shapeRendering="crispEdges" aria-hidden="true">
    <rect x="0" y="0" width="5" height="8" fill="#2b2b2b" />
    <rect x="1" y="1" width="3" height="6" fill="#ffd23f" />
    <rect x="1" y="1" width="1" height="2" fill="#fff6c2" />
    <rect x="3" y="5" width="1" height="2" fill="#e0a800" />
    <rect x="0" y="8" width="5" height="4" fill="#2b2b2b" />
    <rect x="1" y="9" width="3" height="2" fill="#ffd23f" />
    <rect x="3" y="10" width="1" height="1" fill="#e0a800" />
  </svg>
);

export default PixelAlert;
