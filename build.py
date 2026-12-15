# -*- coding: utf-8 -*-
"""把 src/ 下的模块内联为单文件 index.html（零外部依赖，可直接双击打开）。"""
import io
import os
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'src')

ORDER = ['core.js', 'starfield.js', 'tree.js', 'gifts.js', 'photos.js', 'gesture.js', 'music.js', 'ui.js']


def read(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def main():
    css = read(os.path.join(SRC, 'app.css'))
    parts = []
    for name in ORDER:
        parts.append('/* ===== src/%s ===== */\n' % name + read(os.path.join(SRC, name)))
    js = '\n'.join(parts)
    shell = read(os.path.join(SRC, 'shell.html'))
    out = shell.replace('{{CSS}}', css).replace('{{JS}}', js)
    path = os.path.join(BASE, 'index.html')
    with io.open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(out)
    print('built %s  %.1f KB  (css %.1f KB / js %.1f KB)' % (
        path, len(out.encode('utf-8')) / 1024.0,
        len(css.encode('utf-8')) / 1024.0, len(js.encode('utf-8')) / 1024.0))


if __name__ == '__main__':
    sys.exit(main())
