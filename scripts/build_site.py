"""Assembles the standalone website from src/ into the repository root, which GitHub Pages serves. Usage: python3 scripts/build_site.py [out_dir]"""
import hashlib, os, re, shutil, sys
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R = f'{T}/src'; O = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else T)
os.makedirs(O, exist_ok=True)
for f in ('style.css', 'game.js', 'leaderboard.js', 'web/config.js', 'web/store.js', 'brand/icon.svg', 'brand/touch.png', 'brand/share.png'): shutil.copy(f'{R}/{f}', O)
for d in ('data', 'web/vendor'): shutil.copytree(f'{R}/{d}', f'{O}/{os.path.basename(d)}', dirs_exist_ok=True)
h = open(f'{R}/index.html').read()
about = 'Spin a team and a decade, draft nine real NFL players, and try to go 17-0.'
site = re.search(r"const SITE = '([^']+)'", open(f'{R}/game.js').read())[1]
h, n = re.subn(r'<meta name="claude:search"[^>]*>', f'<meta name="description" content="{about}">\n<meta property="og:title" content="17-0 Fantasy Football">\n<meta property="og:description" content="{about}">\n<meta property="og:type" content="website">\n<meta property="og:url" content="{site}">\n<meta property="og:image" content="{site}share.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="17-0 Fantasy Football logo on a football field">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="apple-mobile-web-app-title" content="17-0">\n<link rel="icon" href="icon.svg" type="image/svg+xml">\n<link rel="apple-touch-icon" href="touch.png">', h); assert n == 1
tag = '<script src="leaderboard.js"></script>'; assert h.count(tag) == 1
h = h.replace(tag, ''.join(f'<script src="{s}"></script>\n' for s in ('vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js', 'vendor/firebase-database-compat.js', 'config.js', 'store.js')) + tag)
# private visitor count, on the live site only; our own copy of the script, so no outside code runs next to the sign-in form
h = h.replace('</body>', '<script async src="vendor/count.js" data-goatcounter="https://ck2032.goatcounter.com/count"></script>\n</body>')
# stamp each file's link with its contents, so browsers fetch a changed file instead of reusing an old copy
stamp = lambda m: f'{m[1]}"{m[2]}?v={hashlib.sha256(open(f"{O}/{m[2]}", "rb").read()).hexdigest()[:8]}"'
h, n = re.subn(r'((?:src|href)=)"((?:vendor/)?[\w-]+\.(?:js|css|svg|png))"', stamp, h); assert n == 11, n
open(f'{O}/index.html', 'w').write(h); open(f'{O}/.nojekyll', 'w').close()
print('built', O)
