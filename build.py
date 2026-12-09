import pathlib
d=pathlib.Path(__file__).parent
s=(d/'src'/'shell.html').read_text()
core=(d/'src'/'core.js').read_text(); game=(d/'src'/'game.js').read_text()
assert '</script' not in core+game
s=s.replace('/*CORE*/',core).replace('/*GAME*/',game)
(d/'index.html').write_text(s); print(len(s))
