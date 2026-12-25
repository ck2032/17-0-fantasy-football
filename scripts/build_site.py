"""Assembles the standalone website from src/ into the repository root, which GitHub Pages serves. Usage: python3 scripts/build_site.py [out_dir]"""
import hashlib, os, re, shutil, sys
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R = f'{T}/src'; O = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else T)
os.makedirs(O, exist_ok=True)
for f in ('style.css', 'game.js', 'leaderboard.js', 'web/config.js', 'web/store.js'): shutil.copy(f'{R}/{f}', O)
for d in ('data', 'web/vendor'): shutil.copytree(f'{R}/{d}', f'{O}/{os.path.basename(d)}', dirs_exist_ok=True)
h = open(f'{R}/index.html').read()
about = 'Spin a team and a decade, draft nine real NFL players, and try to go 17-0.'
icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%231f6b3a'/%3E%3Cellipse cx='16' cy='16' rx='12' ry='7.5' fill='%23a4562a' transform='rotate(-35 16 16)'/%3E%3Cpath d='M11 19.500l10-7' stroke='%23fff' stroke-width='2'/%3E%3C/svg%3E"
h, n = re.subn(r'<meta name="claude:search"[^>]*>', f'<meta name="description" content="{about}">\n<meta property="og:title" content="17-0 Fantasy Football">\n<meta property="og:description" content="{about}">\n<link rel="icon" href="{icon}">', h); assert n == 1
tag = '<script src="leaderboard.js"></script>'; assert h.count(tag) == 1
h = h.replace(tag, ''.join(f'<script src="{s}"></script>\n' for s in ('vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js', 'vendor/firebase-database-compat.js', 'config.js', 'store.js')) + tag)
# stamp each file's link with its contents, so browsers fetch a changed file instead of reusing an old copy
stamp = lambda m: f'{m[1]}"{m[2]}?v={hashlib.sha256(open(f"{O}/{m[2]}", "rb").read()).hexdigest()[:8]}"'
h, n = re.subn(r'((?:src|href)=)"((?:vendor/)?[\w-]+\.(?:js|css))"', stamp, h); assert n == 8, n
open(f'{O}/index.html', 'w').write(h); open(f'{O}/.nojekyll', 'w').close()
print('built', O)
