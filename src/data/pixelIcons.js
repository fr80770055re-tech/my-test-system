// 🎨 介面小圖示：原本的 emoji 換成 DOTOWN 粗ドット素材（https://dotown.maeda-design-room.net/）
// 圖檔在 src/assets/icons/，已裁掉四周透明邊並縮回原始點陣大小，顯示時用 pixelated 放大
// 程式裡照樣寫 emoji（<PixelIcon e="🎉" /> 或 iconize('🎉 文字')），這裡決定換成哪張圖；沒列到的照原樣顯示文字
import watch from '../assets/icons/other_watch_01.png';
import exclamation from '../assets/icons/other_exclamationmark_01.png';
import cracker from '../assets/icons/event_cracker_01.png';
import checkbox from '../assets/icons/other_checkbox_02.png';
import arrow from '../assets/icons/other_arrow_01.png';
import cloudy from '../assets/icons/other_cloudy_01.png';
import bulb from '../assets/icons/other_light_bulb_01.png';
import luckyCat from '../assets/icons/event_beckoning-cat_02.png';
import basket from '../assets/icons/other_shoppingbasket_01.png';
import shuriken from '../assets/icons/other_shuriken.png';
import newMark from '../assets/icons/other_new_01.png';
import graph from '../assets/icons/other_graph_01.png';
import wrench from '../assets/icons/other_wrench_01.png';
import notebook from '../assets/icons/other_book_04.png';
import openBook from '../assets/icons/other_book_05.png';
import batsu from '../assets/icons/other_bastu_01.png';
import ribbon from '../assets/icons/other_ribbon_01.png';
import archery from '../assets/icons/sports_archery_01.png';
import dumbbell from '../assets/icons/sports_dumbbell_01.png';
import maru from '../assets/icons/other_maru_01.png';
import redBook from '../assets/icons/other_book_03.png';
import present from '../assets/icons/event_present_01.png';
import medal from '../assets/icons/other_medal_01.png';
import folder from '../assets/icons/other_file_01.png';
import blueFolder from '../assets/icons/other_file_02.png';
import greenBook from '../assets/icons/other_book_02.png';
import school from '../assets/icons/town_school_01.png';
import clipboard from '../assets/icons/other_clipboard_01.png';
import money from '../assets/icons/money.png';
import tablet from '../assets/icons/other_tablet_01.png';
import calculator from '../assets/icons/other_calculator_01.png';
import boy from '../assets/icons/maede_boy_01.png';
import ban from '../assets/icons/other_ban_01.png';
import teacher from '../assets/icons/pearson_lady_01.png';
import glitter from '../assets/icons/other_glitter_02.png';
import bench from '../assets/icons/town_bench_01.png';
import runner from '../assets/icons/sports_run_02.png';
import magnifier from '../assets/icons/other_magnifyingglass_01.png';
import memo from '../assets/icons/other_memo_01.png';
import graduation from '../assets/icons/event_graduation_01.png';
import filebox from '../assets/icons/other_filebox_01.png';
import question from '../assets/icons/other_questionmark_01.png';
import phone from '../assets/icons/other_sumartphone_01.png';
import rocket from '../assets/icons/other_rocket_01.png';
import ticket from '../assets/icons/other_ticket_01.png';
import key from '../assets/icons/other_key_02.png';
import flag from '../assets/icons/other_checkerflag_01-1.png';
import speaker from '../assets/icons/other_speaker_01.png';
import letter from '../assets/icons/other_lettter_01.png';
import glasses from '../assets/icons/other_glasses_01.png';
import thunder from '../assets/icons/other_thunder_01.png';
import crown from '../assets/icons/other_crown_01.png';
import like from '../assets/icons/other_like_01.png';
import rain from '../assets/icons/other_rain_01.png';

// rotate：箭頭只有一張（朝上），用旋轉做出左右
const left = { src: arrow, rotate: -90 };
const right = { src: arrow, rotate: 90 };

export const PIXEL_ICONS = {
  '⏳': { src: watch }, '⏱️': { src: watch }, '⏱': { src: watch },
  '⚠️': { src: exclamation }, '⚠': { src: exclamation },
  '🎉': { src: cracker },
  '✅': { src: checkbox }, '✔': { src: checkbox }, '✔️': { src: checkbox },
  '🔄': { src: arrow }, '⬅': left, '⬅️': left, '👉': right, '➔': right,
  '😅': { src: cloudy }, '😢': { src: rain }, '😵': { src: thunder },
  '💡': { src: bulb }, '🧠': { src: bulb },
  '🎲': { src: luckyCat },
  '🛍️': { src: basket }, '🛍': { src: basket },
  '⚔️': { src: shuriken }, '⚔': { src: shuriken },
  '➕': { src: newMark }, '🆕': { src: newMark },
  '📊': { src: graph },
  '⚙️': { src: wrench }, '⚙': { src: wrench },
  '📒': { src: notebook },
  '📖': { src: openBook },
  '✕': { src: batsu }, '❌': { src: batsu }, '✖': { src: batsu }, '✖️': { src: batsu }, '🗑️': { src: batsu }, '🗑': { src: batsu },
  '🎀': { src: ribbon },
  '🎯': { src: archery },
  '💪': { src: dumbbell },
  '⭕': { src: maru }, '🙋': { src: maru },
  '📕': { src: redBook },
  '🎁': { src: present },
  '🏅': { src: medal },
  '📂': { src: folder }, '📥': { src: blueFolder },
  '📚': { src: greenBook }, '✏️': { src: greenBook },
  '👥': { src: school },
  '📋': { src: clipboard }, '📝': { src: clipboard },
  '💰': { src: money },
  '🎮': { src: tablet },
  '🧮': { src: calculator },
  '🧑‍🤝‍🧑': { src: boy },
  '🚫': { src: ban }, '🧹': { src: ban },
  '👩‍🏫': { src: teacher },
  '🌟': { src: glitter },
  '🪑': { src: bench },
  '🚶': { src: runner },
  '🔍': { src: magnifier }, '🧐': { src: magnifier },
  '📅': { src: memo },
  '🧑‍🎓': { src: graduation },
  '💾': { src: filebox },
  '❓': { src: question },
  '📶': { src: phone },
  '🚀': { src: rocket },
  '🪪': { src: ticket },
  '🔗': { src: key }, '🔑': { src: key },
  '⏹': { src: flag }, '⏹️': { src: flag },
  '⏭': { src: speaker }, '⏭️': { src: speaker },
  '📭': { src: letter },
  '🔁': { src: glasses },
  '🏆': { src: crown },
  '👍': { src: like },
};
