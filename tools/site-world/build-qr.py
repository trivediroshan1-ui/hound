#!/usr/bin/env python3
"""Draws the QR codes a visitor on a computer scans to get Hound on their phone:
site/media/qr-home.svg and qr-get.svg. Needs OpenCV.

    python3 tools/site-world/build-qr.py

c= is the campaign store-links.js counts the installs under."""
import os
import cv2, numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site/media')
for name, campaign in (('qr-home', 'home-qr'), ('qr-get', 'get-qr')):
    url = f'https://houndchallenge.net/get?c={campaign}'
    p = cv2.QRCodeEncoder_Params(); p.correction_level = cv2.QRCODE_ENCODER_CORRECT_LEVEL_M
    m = cv2.QRCodeEncoder_create(p).encode(url)
    on = m < 128; ys, xs = np.where(on); on = on[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; n = len(on)
    path = ''.join(f'M{x + 4} {y + 4}h1v1h-1z' for y in range(n) for x in range(n) if on[y, x])
    with open(os.path.join(OUT, name + '.svg'), 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n + 8} {n + 8}" shape-rendering="crispEdges"><path fill="#f3ede1" d="M0 0h{n + 8}v{n + 8}H0z"/><path fill="#1f2233" d="{path}"/></svg>\n')
    big = np.where(np.pad(on, 4), 0, 255).astype(np.uint8); big = cv2.resize(big, None, fx=8, fy=8, interpolation=cv2.INTER_NEAREST)
    assert cv2.QRCodeDetector().detectAndDecode(big)[0] == url, name
    print(name, n, 'modules', url)
