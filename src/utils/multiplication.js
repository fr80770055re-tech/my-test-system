import { factKey, parseFact } from './mathFacts';

// 🌟 乘法打怪的題目：九九乘法（2～9）與進階乘法（到 15×15，至少一個數是 10～15）

export const MATH_LEVELS = {
  basic: { name: '九九乘法', desc: '2～9 的乘法' },
  advanced: { name: '進階乘法', desc: '到 15 × 15，至少一個數是 10～15' },
};

const randInt = (lo, hi, rand) => lo + Math.floor(rand() * (hi - lo + 1));

// 指定某一題（例如弱點題 7x8）出題，順序隨機（7×8 或 8×7）
export const makeFactQuestion = (key, rand = Math.random) => {
  const [x, y] = parseFact(key);
  const [a, b] = rand() < 0.5 ? [x, y] : [y, x];
  return buildQuestion(a, b, rand);
};

const buildQuestion = (a, b, rand) => {
  const text = `${a} × ${b} = ?`;
  const answer = a * b;
  // 誘答選項：差一列（多乘或少乘一次）、個位相同差 10、差一點點
  const pool = [...new Set([
    (a + 1) * b, (a - 1) * b, a * (b + 1), a * (b - 1),
    answer + 10, answer - 10, answer + 1, answer - 1, answer + 2, answer - 2,
  ])].filter(n => n > 0 && n !== answer);
  const distractors = [];
  while (distractors.length < 3 && pool.length > 0) {
    distractors.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  const options = [answer, ...distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { text, answer, options, key: factKey(a, b) };
};

export const makeMultiplication = (levelKey, rand = Math.random, avoidText = null) => {
  for (let tries = 0; tries < 20; tries++) {
    let a;
    let b;
    if (levelKey === 'advanced') {
      const big = randInt(10, 15, rand);
      const other = randInt(2, 15, rand);
      [a, b] = rand() < 0.5 ? [big, other] : [other, big];
    } else {
      a = randInt(2, 9, rand);
      b = randInt(2, 9, rand);
    }
    if (`${a} × ${b} = ?` === avoidText) continue;
    return buildQuestion(a, b, rand);
  }
  return makeMultiplication(levelKey, rand, null);
};
