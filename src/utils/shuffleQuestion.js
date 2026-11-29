// 🌟 獨立的洗牌小幫手：負責把選項打亂，並重新標定正確答案的位置（正式測驗與搶答對抗共用）
export const shuffleQuestion = (q) => {
  // 1. 先記住「正確答案的文字」是什麼
  const correctText = q.options[q.correct_answer];

  // 2. 把所有有內容的選項抓出來過濾掉空白的，並打亂順序
  const validOptions = Object.values(q.options).filter(opt => opt && opt.trim() !== '');
  const shuffledOptions = validOptions.sort(() => Math.random() - 0.5);

  // 3. 重新分配給 A, B, C, D
  const newOptions = {};
  let newCorrectAnswer = 'A'; // 預設值
  const labels = ['A', 'B', 'C', 'D'];

  shuffledOptions.forEach((text, idx) => {
    const label = labels[idx];
    newOptions[label] = text;
    // 如果這個文字跟原本的正確文字一樣，那這個位置就是新的正確答案！
    if (text === correctText) {
      newCorrectAnswer = label;
    }
  });

  return { ...q, options: newOptions, correct_answer: newCorrectAnswer };
};
