import basic_morning from '../assets/thing_chick_01.png';
import basic_thanks from '../assets/thing_frog_01.png';
import basic_ok from '../assets/icons/other_like_01.png';
import basic_go from '../assets/icons/sports_run_02.png';
import basic_congrats from '../assets/icons/event_cracker_01.png';
import basic_sorry from '../assets/icons/other_rain_01.png';
import basic_gotit from '../assets/icons/other_light_bulb_01.png';
import basic_ask from '../assets/icons/other_questionmark_01.png';
import animal_relax from '../assets/thing_capybbara_01.png';
import animal_offschool from '../assets/thing_panda_01.png';
import animal_sleepy from '../assets/thing_koala_01.png';
import animal_trust from '../assets/thing_lion_01.png';
import animal_letsgo from '../assets/thing_penguin_01.png';
import animal_wow from '../assets/thing_whale_01.png';
import animal_wait from '../assets/thing_sloth_01.png';
import animal_hungry from '../assets/thing_squirrel_01.png';
import monster_shock from '../assets/monsters/omoro_alien_02.png';
import monster_happy from '../assets/monsters/omoro_alien_05.png';
import monster_shy from '../assets/monsters/omoro_alien_03.png';
import monster_tired from '../assets/monsters/person_zombie_01.png';
import monster_night from '../assets/monsters/thing_bat_01.png';
import monster_yeah from '../assets/monsters/thing_crab_01.png';
import monster_charge from '../assets/monsters/thing_shark_01.png';
import monster_love from '../assets/monsters/other_heart_01.png';

// 🌟 聊天室貼圖：DOTOWN 像素圖＋一句話。貼圖 id 是「組_名稱」，firestore.rules 用前半段檢查有沒有買過這一組
// 買過的組記在 users.owned_items，寫成 stickers_組（例如 stickers_animal）
// 新增一組：在這裡加，並把組名加進 firestore.rules 的 stickerOk
export const STICKER_PACKS = [
  {
    id: 'basic', name: '基本', price: 0,
    stickers: [
      { id: 'basic_morning', src: basic_morning, label: '早安' },
      { id: 'basic_thanks', src: basic_thanks, label: '謝謝你' },
      { id: 'basic_ok', src: basic_ok, label: '沒問題' },
      { id: 'basic_go', src: basic_go, label: '加油' },
      { id: 'basic_congrats', src: basic_congrats, label: '恭喜' },
      { id: 'basic_sorry', src: basic_sorry, label: '對不起' },
      { id: 'basic_gotit', src: basic_gotit, label: '我懂了' },
      { id: 'basic_ask', src: basic_ask, label: '請教一下' },
    ],
  },
  {
    id: 'animal', name: '動物日常', price: 80,
    stickers: [
      { id: 'animal_relax', src: animal_relax, label: '好放鬆' },
      { id: 'animal_offschool', src: animal_offschool, label: '放學了' },
      { id: 'animal_sleepy', src: animal_sleepy, label: '好想睡' },
      { id: 'animal_trust', src: animal_trust, label: '交給我' },
      { id: 'animal_letsgo', src: animal_letsgo, label: '一起走' },
      { id: 'animal_wow', src: animal_wow, label: '哇！' },
      { id: 'animal_wait', src: animal_wait, label: '等我一下' },
      { id: 'animal_hungry', src: animal_hungry, label: '肚子餓了' },
    ],
  },
  {
    id: 'monster', name: '怪獸心情', price: 80,
    stickers: [
      { id: 'monster_shock', src: monster_shock, label: '什麼？' },
      { id: 'monster_happy', src: monster_happy, label: '太開心了' },
      { id: 'monster_shy', src: monster_shy, label: '好害羞' },
      { id: 'monster_tired', src: monster_tired, label: '好累喔' },
      { id: 'monster_night', src: monster_night, label: '晚安' },
      { id: 'monster_yeah', src: monster_yeah, label: '耶！' },
      { id: 'monster_charge', src: monster_charge, label: '衝啊' },
      { id: 'monster_love', src: monster_love, label: '最喜歡大家' },
    ],
  },
];

export const STICKERS = Object.fromEntries(STICKER_PACKS.flatMap(p => p.stickers).map(s => [s.id, s]));
export const packItemId = (packId) => `stickers_${packId}`;
export const ownsPack = (pack, ownedItems) => pack.price === 0 || (ownedItems || []).includes(packItemId(pack.id));
// 訊息的文字版：聊天列表、還沒更新網頁的同學會看到這個
export const stickerText = (sticker) => `【貼圖】${sticker.label}`;
