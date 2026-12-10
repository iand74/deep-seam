import pathlib, base64, sys, json, hashlib
d=pathlib.Path(__file__).parent
src=d/'src' if (d/'src').exists() else d
icons=d/'icons' if (d/'icons').exists() else d
s=(src/'shell.html').read_text()
core=(src/'core.js').read_text(); game=(src/'game.js').read_text()
ver=hashlib.sha1((core+game).encode()).hexdigest()[:8]
(d/'js').mkdir(exist_ok=True)
(d/'js'/'core.js').write_text(core); (d/'js'/'game.js').write_text(game)
b64=lambda p:'data:image/png;base64,'+base64.b64encode(p.read_bytes()).decode()
s=s.replace('/*VER*/',ver).replace('/*ICONDATA*/',b64(icons/'icon-180.png')).replace('/*FAVDATA*/',b64(icons/'icon-64.png'))
if '--repo' in sys.argv:
    s=s.replace('<!--MANIFEST-->','<link rel="manifest" href="manifest.webmanifest">')
    (d/'manifest.webmanifest').write_text(json.dumps({"name":"Deep Seam","short_name":"Deep Seam","start_url":".","display":"fullscreen","orientation":"any","background_color":"#0b0806","theme_color":"#0b0806","icons":[{"src":"icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]},indent=2))
else:
    s=s.replace('<!--MANIFEST-->\n','')
(d/'index.html').write_text(s); print(len(s), ver)
