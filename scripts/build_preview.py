"""Assembles the private preview page: the game with a stand-in for accounts and the leaderboard. Usage: python3 scripts/build_preview.py out_dir"""
import os, shutil, sys
R = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src'); O = sys.argv[1]
os.makedirs(f'{O}/data', exist_ok=True)
for f in ('style.css', 'game.js', 'leaderboard.js', 'preview.js', 'data/players.json'): shutil.copy(f'{R}/{f}', f'{O}/{f}')
h = open(f'{R}/index.html').read(); tag = '<script src="leaderboard.js"></script>'; assert h.count(tag) == 1
open(f'{O}/index.html', 'w').write(h.replace(tag, '<script src="preview.js"></script>\n' + tag))
