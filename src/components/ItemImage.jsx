import glitterImg from '../assets/icons/other_glitter_02.png';
import shootingStarImg from '../assets/fx/shootingstar_02.png';

// 🌟 造型圖片：一般造型就是一張 <img>（跟以前一樣）；
// 炫彩版外面包一層同樣大小的框，圖片加上特效，再疊上 DOTOWN 的亮晶晶／流星
// effect：null（一般）、'rainbow' 彩虹變色、'gold' 金光閃閃、'stars' 跳跳星星
const stopBubble = (e) => e.stopPropagation(); // 特效動畫結束（減少動態效果時）不要觸發外層的「跳一下」處理
const decoImg = { position: 'absolute', height: 'auto', imageRendering: 'pixelated', pointerEvents: 'none' };

const ItemImage = ({ src, effect, alt = '', style }) => {
  if (!effect) return <img src={src} alt={alt} style={style} />;
  const { objectFit = 'contain', objectPosition, ...box } = style || {};
  return (
    <span
      className={`fx-box fx-${effect}`}
      style={{ display: 'inline-block', position: 'relative', lineHeight: 0, ...box }}
      onAnimationEnd={stopBubble}
    >
      <img src={src} alt={alt} className="fx-img" style={{ display: 'block', width: '100%', height: '100%', objectFit, objectPosition }} />
      {effect === 'gold' && (<>
        <img src={glitterImg} alt="" aria-hidden="true" className="fx-spark" style={{ ...decoImg, top: '4%', left: '6%', width: '24%' }} />
        <img src={glitterImg} alt="" aria-hidden="true" className="fx-spark" style={{ ...decoImg, top: '20%', right: '4%', width: '18%', animationDelay: '-0.4s' }} />
        <img src={glitterImg} alt="" aria-hidden="true" className="fx-spark" style={{ ...decoImg, bottom: '8%', left: '16%', width: '16%', animationDelay: '-0.8s' }} />
      </>)}
      {effect === 'stars' && (
        <span className="fx-orbit" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <img src={shootingStarImg} alt="" aria-hidden="true" style={{ ...decoImg, top: '3%', left: '35%', width: '30%' }} />
        </span>
      )}
    </span>
  );
};

export default ItemImage;
