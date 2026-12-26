#!/usr/bin/env python3
"""Takes the still pictures the home page shows while the 3D loads, or where it
can't run, and the picture for shared links: site/media/day/.

    python3 tools/site-world/build-stills.py

Needs Playwright (with Chromium) and OpenCV. Run it after changing the world."""
import base64, functools, http.server, os, threading
import cv2, numpy as np
from playwright.sync_api import sync_playwright

SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site')
OUT = os.path.join(SITE, 'media/day')
PAGE = '''<!doctype html><style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas id=c></canvas>
<script src="/world/letters.js"></script><script src="/world/world.js"></script><script src="/world/stage.js"></script>
<script>w=HoundWorld.start(document.getElementById('c'),{force:true,manual:true,still:true,onready:function(){window.ready=1}})</script>'''

class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/still': return super().do_GET()
        self.send_response(200); self.send_header('Content-Type', 'text/html'); self.end_headers(); self.wfile.write(PAGE.encode())
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=SITE))
threading.Thread(target=server.serve_forever, daemon=True).start()
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for w, h, scale, stops, name, quality in [(1600, 900, 1, [*range(8), 'wake'], '{}.webp', 72), (390, 664, 2, [*range(8), 'wake'], '{}-phone.webp', 70), (1200, 630, 1.5, [0], 'share.jpg', 86)]:
        page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=scale)
        page.goto(f'http://127.0.0.1:{server.server_port}/still'); page.wait_for_function('window.ready', timeout=60000)
        for i in stops:
            url = page.evaluate("i=>new Promise(r=>{if(i==='wake')w.bed();else w.jump(i);setTimeout(()=>{if(i!=='wake')w.settle();r(w.shot('image/png'))},900)})", i)
            im = cv2.imdecode(np.frombuffer(base64.b64decode(url.split(',')[1]), np.uint8), 1)
            f = os.path.join(OUT, name.format(i))
            if f.endswith('jpg'): im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA)
            cv2.imwrite(f, im, [cv2.IMWRITE_JPEG_QUALITY if f.endswith('jpg') else cv2.IMWRITE_WEBP_QUALITY, quality])
            print(os.path.basename(f), os.path.getsize(f) // 1024, 'KB')
        page.close()
    browser.close()
