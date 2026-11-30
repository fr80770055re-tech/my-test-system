# 標題圖產生器：在 scripts/ 資料夾提供網頁，並把網頁送回來的 PNG 存到 src/assets/titles/
# 用法見 scripts/README-title-images.md
import base64
import http.server
import os
from functools import partial

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'src', 'assets', 'titles')


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        name = os.path.basename(self.path)
        if not name.endswith('.png'):
            self.send_error(400)
            return
        data = self.rfile.read(int(self.headers['Content-Length'])).decode()
        with open(os.path.join(OUT, name), 'wb') as f:
            f.write(base64.b64decode(data.split(',', 1)[1]))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'ok')


os.makedirs(OUT, exist_ok=True)
print('開啟 http://127.0.0.1:5197/title-images/render.html ，在主控台執行 await renderAll()')
http.server.ThreadingHTTPServer(('127.0.0.1', 5197), partial(Handler, directory=os.path.join(ROOT, 'scripts'))).serve_forever()
