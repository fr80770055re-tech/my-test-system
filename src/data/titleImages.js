// 🌟 標題圖：用 justfont「chalkdayfont」在本機排好字後輸出的 PNG（字型授權允許做成網站圖片素材，但不能把字型檔放上網站）。
// 這個檔案由 scripts/title-images/gen-map.py 產生；要新增標題請看 scripts/README-title-images.md。

import t0 from '../assets/titles/app_name.png';
import t1 from '../assets/titles/my_style.png';
import t2 from '../assets/titles/shop.png';
import t3 from '../assets/titles/teacher_console.png';
import t4 from '../assets/titles/import_csv.png';
import t5 from '../assets/titles/new_question.png';
import t6 from '../assets/titles/session_records.png';
import t7 from '../assets/titles/student_status.png';
import t8 from '../assets/titles/wrong_ranking.png';
import t9 from '../assets/titles/settings.png';
import t10 from '../assets/titles/countdown.png';
import t11 from '../assets/titles/lottery.png';
import t12 from '../assets/titles/think_again.png';
import t13 from '../assets/titles/perfect.png';
import t14 from '../assets/titles/quiz_over.png';
import t15 from '../assets/titles/review_answers.png';
import t16 from '../assets/titles/dojo.png';
import t17 from '../assets/titles/report.png';
import t18 from '../assets/titles/battle.png';
import t19 from '../assets/titles/battle_over.png';
import t20 from '../assets/titles/open_battle.png';
import t21 from '../assets/titles/top5.png';
import t22 from '../assets/titles/wrong_top5.png';
import t23 from '../assets/titles/red_win.png';
import t24 from '../assets/titles/blue_win.png';
import t25 from '../assets/titles/tie.png';
import t26 from '../assets/titles/role.png';
import t27 from '../assets/titles/accessory.png';
import t28 from '../assets/titles/subject.png';
import t29 from '../assets/titles/unit.png';
import t30 from '../assets/titles/mode.png';
import t31 from '../assets/titles/current_group.png';
import t32 from '../assets/titles/whole_class.png';
import t33 from '../assets/titles/seat_settings.png';
import t34 from '../assets/titles/question_bank.png';
import t35 from '../assets/titles/waiting_room.png';
import t36 from '../assets/titles/seconds_per_q.png';
import t37 from '../assets/titles/question_count.png';
import t38 from '../assets/titles/chinese_quiz.png';
import t39 from '../assets/titles/math_quiz.png';
import t40 from '../assets/titles/leave_quiz.png';
import t41 from '../assets/titles/screen_stuck.png';
import t42 from '../assets/titles/switch_browser.png';

// 文字 → { src, ratio }（ratio = 寬 / 高，用來決定圖片在畫面上的寬度）
export const TITLE_IMAGES = {
  "五年忠班隨手測": { src: t0, ratio: 6.854 },
  "我的造型": { src: t1, ratio: 3.823 },
  "造型商城": { src: t2, ratio: 3.917 },
  "教師控制台": { src: t3, ratio: 4.844 },
  "匯入題庫 CSV": { src: t4, ratio: 5.948 },
  "新增圖文題目": { src: t5, ratio: 5.708 },
  "測驗場次紀錄（初測 vs 最終分數）": { src: t6, ratio: 15.000 },
  "各生測驗情形": { src: t7, ratio: 5.885 },
  "單題錯題排行榜 (首答錯誤率)": { src: t8, ratio: 12.875 },
  "系統設定": { src: t9, ratio: 3.750 },
  "倒數計時": { src: t10, ratio: 3.969 },
  "命運抽籤": { src: t11, ratio: 3.917 },
  "再想一想！": { src: t12, ratio: 4.552 },
  "完美過關！": { src: t13, ratio: 4.500 },
  "測驗結束！": { src: t14, ratio: 4.531 },
  "這幾題再看一次答案：": { src: t15, ratio: 9.500 },
  "九九乘法道場": { src: t16, ratio: 5.896 },
  "結算報告": { src: t17, ratio: 3.875 },
  "搶答對抗": { src: t18, ratio: 3.979 },
  "對抗結束！": { src: t19, ratio: 4.552 },
  "開一場搶答對抗": { src: t20, ratio: 6.896 },
  "前 5 名": { src: t21, ratio: 2.812 },
  "錯題 Top 5（一起檢討）": { src: t22, ratio: 10.354 },
  "紅隊獲勝！": { src: t23, ratio: 4.542 },
  "藍隊獲勝！": { src: t24, ratio: 4.469 },
  "雙方平手！": { src: t25, ratio: 4.542 },
  "人物角色": { src: t26, ratio: 3.729 },
  "飾品配件": { src: t27, ratio: 3.948 },
  "科目": { src: t28, ratio: 1.750 },
  "單元": { src: t29, ratio: 1.844 },
  "模式": { src: t30, ratio: 1.875 },
  "目前群組：": { src: t31, ratio: 4.323 },
  "全班：": { src: t32, ratio: 2.490 },
  "座位表設定：": { src: t33, ratio: 5.521 },
  "已建立的題庫": { src: t34, ratio: 5.771 },
  "等待室": { src: t35, ratio: 2.792 },
  "每題秒數": { src: t36, ratio: 3.938 },
  "題數": { src: t37, ratio: 1.938 },
  "國語測驗": { src: t38, ratio: 3.885 },
  "數學測驗": { src: t39, ratio: 3.979 },
  "要離開測驗嗎？": { src: t40, ratio: 6.594 },
  "糟糕，畫面卡住了": { src: t41, ratio: 7.698 },
  "請切換瀏覽器": { src: t42, ratio: 5.823 },
};
