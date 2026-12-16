"""Inline hic-core.css/js into each game so every game is one standalone HTML file."""
import pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
src, dist = root / 'src', root / 'dist'
dist.mkdir(exist_ok=True)
css = (src / 'hic-core.css').read_text()
js = (src / 'hic-core.js').read_text()
for f in sorted(src.glob('*.html')):
    h = f.read_text()
    h = h.replace('<link rel="stylesheet" href="hic-core.css">', '<style>\n' + css + '</style>')
    h = h.replace('<script src="hic-core.js"></script>', '<script>\n' + js + '</script>')
    (dist / f.name).write_text(h)
    print('built', f.name, len(h))
