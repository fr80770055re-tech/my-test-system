// 🌟 打怪模式的怪物（DOTOWN 像素圖，已裁切成原始點陣大小）
import alien1 from '../assets/monsters/omoro_alien_01.png';
import alien2 from '../assets/monsters/omoro_alien_02.png';
import alien3 from '../assets/monsters/omoro_alien_03.png';
import alien4 from '../assets/monsters/omoro_alien_04.png';
import alien5 from '../assets/monsters/omoro_alien_05.png';
import alien6 from '../assets/monsters/omoro_alien_06.png';
import bat from '../assets/monsters/thing_bat_01.png';
import crab from '../assets/monsters/thing_crab_01.png';
import crow from '../assets/monsters/thing_crow_01.png';
import pumpkin from '../assets/monsters/event_pumpkin_03.png';
import zombie1 from '../assets/monsters/person_zombie_01.png';
import zombie2 from '../assets/monsters/person_zombie_02.png';
import shark from '../assets/monsters/thing_shark_01.png';
import slime from '../assets/baebon3.png';

export const MINIONS = [
  { name: '紫色外星人', img: alien1 },
  { name: '綠色外星人', img: alien2 },
  { name: '粉紅外星人', img: alien3 },
  { name: '藍色外星人', img: alien4 },
  { name: '黃色外星人', img: alien5 },
  { name: '深藍外星人', img: alien6 },
  { name: '夜行蝙蝠', img: bat },
  { name: '橫行螃蟹', img: crab },
  { name: '搗蛋烏鴉', img: crow },
];

export const BOSSES = [
  { name: '南瓜魔王', img: pumpkin },
  { name: '殭屍大王', img: zombie1 },
  { name: '殭屍女王', img: zombie2 },
  { name: '巨齒鯊魚', img: shark },
  { name: '愛心史萊姆王', img: slime },
];

// 隨機挑 count 隻不重複的小怪，再加一隻王
export const pickMonsters = (minionCount, rand = Math.random) => {
  const pool = [...MINIONS];
  const picked = [];
  while (picked.length < minionCount && pool.length > 0) picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return [...picked, { ...BOSSES[Math.floor(rand() * BOSSES.length)], boss: true }];
};
