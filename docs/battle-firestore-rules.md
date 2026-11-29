# 搶答對抗：Firestore 規則

Firestore 規則是在 Firebase 後台管理的。專案根目錄的 [`firestore.rules`](../firestore.rules) 是**完整版規則**：
後台原本的規則一字不改，只在最後加上搶答對抗用的 `battles` 區塊（已用 `firebase deploy --dry-run` 確認可以編譯）。

## 怎麼貼

1. 打開 Firebase 後台 → Firestore Database → **規則**。
2. 點進編輯器，全選（Mac：⌘A）後刪除。
3. 把 `firestore.rules` 的全部內容貼上，按「**發布**」。

## `quiz_logs` 不用改

對抗中每題對錯會寫進 `quiz_logs`，多一個 `source: 'battle'` 欄位。現有規則只檢查 `userId` 是不是自己，沒有限制欄位，所以不用改。

## 發布後怎麼確認

1. 老師帳號進「教師後台 → ⚔️ 搶答對抗」，按「開房」不會出現「請確認 Firestore 規則已更新」。
2. 學生帳號登入後會自動跳進等待室，老師端「已進場」人數會增加。
3. 開始後學生點答案會顯示「已送出」，不會出現「答案沒有送出去」。
