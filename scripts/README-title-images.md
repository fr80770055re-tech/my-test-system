# 標題圖（chalkdayfont）

網站上的大標題用 justfont「chalkdayfont」做成圖片。這套字型的授權**只允許做成圖片放上網站，不允許把字型檔（含子集合）上傳到伺服器**，所以：

- 字型檔只放在老師自己的電腦，**不要 commit**（`scripts/title-images/*.ttf` 已列入 `.gitignore`）。
- 網站內文用的是開源的「芫荽 Iansui」（SIL OFL 1.1），由 `scripts/build-font.py` 切成小檔。

## 新增或修改標題

1. 在 `scripts/title-images.json` 加一筆 `["英文代號", "標題文字"]`。
2. 把 `chalkdayfont.ttf` 複製到 `scripts/title-images/`。
3. 執行 `python3 scripts/title-images/server.py`，用瀏覽器開 `http://127.0.0.1:5197/title-images/render.html`，在主控台輸入 `await renderAll()`。PNG 會存到 `src/assets/titles/`。
4. 執行 `python3 scripts/title-images/gen-map.py`，自動重新產生 `src/data/titleImages.js`（文字、寬高比）。
5. 畫面上用 `<TitleText text="標題文字" />`；找不到圖的文字會自動照常顯示成一般文字。
