import pathlib, base64, sys, json
d=pathlib.Path(__file__).parent
src=d/'src' if (d/'src').exists() else d
s=(src/'shell.html').read_text()
core=(src/'core.js').read_text(); game=(src/'game.js').read_text()
assert '</script' not in core+game
b64=lambda p:'data:image/png;base64,'+base64.b64encode((d/p).read_bytes()).decode()
icons=d/'icons' if (d/'icons').exists() else d
s=s.replace('/*CORE*/',core).replace('/*GAME*/',game)
s=s.replace('/*ICONDATA*/',b64(icons.relative_to(d)/'icon-180.png')).replace('/*FAVDATA*/',b64(icons.relative_to(d)/'icon-64.png'))
if '--repo' in sys.argv:
    s=s.replace('<!--MANIFEST-->','<link rel="manifest" href="manifest.webmanifest">')
    (d/'manifest.webmanifest').write_text(json.dumps({"name":"Deep Seam","short_name":"Deep Seam","start_url":".","display":"fullscreen","orientation":"any","background_color":"#0b0806","theme_color":"#0b0806","icons":[{"src":"icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]},indent=2))
else:
    s=s.replace('<!--MANIFEST-->\n','')
(d/'index.html').write_text(s); print(len(s))
