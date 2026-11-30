# 依 scripts/title-images.json 與 src/assets/titles/*.png 的寬高，重新產生 src/data/titleImages.js
import json, os, struct

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
items = json.load(open(os.path.join(ROOT, 'scripts', 'title-images.json'), encoding='utf-8'))

head = '''// 🌟 標題圖：用 justfont「chalkdayfont」在本機排好字後輸出的 PNG（字型授權允許做成網站圖片素材，但不能把字型檔放上網站）。
// 這個檔案由 scripts/title-images/gen-map.py 產生；要新增標題請看 scripts/README-title-images.md。
'''
imports, rows = [], []
for i, (key, text, *_) in enumerate(items):
    with open(os.path.join(ROOT, 'src', 'assets', 'titles', f'{key}.png'), 'rb') as f:
        w, h = struct.unpack('>II', f.read(24)[16:24])
    imports.append(f"import t{i} from '../assets/titles/{key}.png';")
    rows.append(f'  {json.dumps(text, ensure_ascii=False)}: {{ src: t{i}, ratio: {w / h:.3f} }},')

out = head + '\n' + '\n'.join(imports) + '\n\n// 文字 → { src, ratio }（ratio = 寬 / 高，用來決定圖片在畫面上的寬度）\nexport const TITLE_IMAGES = {\n' + '\n'.join(rows) + '\n};\n'
open(os.path.join(ROOT, 'src', 'data', 'titleImages.js'), 'w', encoding='utf-8').write(out)
print(len(items), 'titles')
