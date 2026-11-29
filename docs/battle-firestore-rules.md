# 搶答對抗：需要加進 Firestore 規則的內容

Firestore 規則不在這個專案裡，是在 Firebase 後台管理的。搶答對抗會用到新的 `battles` 資料表，
請到 **Firebase 後台 → Firestore Database → 規則**，把下面這段貼進 `match /databases/{database}/documents { ... }` 裡面
（和現有的 `match /users/...`、`match /questions/...` 放在同一層），再按「發布」。

```
    // ===== 搶答對抗 =====
    function isBattleTeacher() {
      return request.auth != null && request.auth.token.email == "fr80770055re@gmail.com";
    }

    match /battles/{gameId} {
      // 房間狀態：登入的人都能看，只有老師能開房、出題、結算
      allow read: if request.auth != null;
      allow write: if isBattleTeacher();

      // 整副題目與正解：只有老師看得到，學生無法偷看答案
      match /secret/{docId} {
        allow read, write: if isBattleTeacher();
      }

      // 玩家：學生只能用自己的帳號進場（只能寫名字），隊伍、分數、名次由老師端寫入
      match /players/{uid} {
        allow read: if request.auth != null;
        allow create: if request.auth != null && request.auth.uid == uid
          && request.resource.data.keys().hasOnly(['uid', 'name', 'joinedAt'])
          && request.resource.data.uid == uid
          && request.resource.data.joinedAt == request.time;
        allow update, delete: if isBattleTeacher();
      }

      // 作答：學生只能在「出題中」替自己的「目前這一題」送一次答案，送出後不能改
      match /answers/{answerId} {
        allow read: if isBattleTeacher()
          || (request.auth != null && resource.data.uid == request.auth.uid);
        allow create: if request.auth != null
          && request.resource.data.keys().hasOnly(['uid', 'qIndex', 'choice', 'answeredAt'])
          && request.resource.data.uid == request.auth.uid
          && answerId == request.auth.uid + '_' + string(request.resource.data.qIndex)
          && request.resource.data.choice in ['A', 'B', 'C', 'D']
          && request.resource.data.answeredAt == request.time
          && get(/databases/$(database)/documents/battles/$(gameId)).data.status == 'question'
          && get(/databases/$(database)/documents/battles/$(gameId)).data.qIndex == request.resource.data.qIndex;
        allow update, delete: if false;
      }
    }
```

## 另外要確認的一件事：`quiz_logs`

對抗中每題的對錯會由學生端寫進現有的 `quiz_logs`，比正式測驗多一個欄位 `source: 'battle'`。
如果您現在的 `quiz_logs` 規則有用 `keys().hasOnly([...])` 限制欄位，請把 `'source'` 加進清單；
沒有限制欄位的話就不用改。

## 發布後怎麼確認

1. 老師帳號進「教師後台 → ⚔️ 搶答對抗」，能看到開房畫面、按「開房」不會出現「請確認 Firestore 規則已更新」。
2. 學生帳號登入後會自動跳進等待室，老師端「已進場」人數會增加。
3. 開始後學生點答案會顯示「已送出」，不會出現「答案沒有送出去」。
