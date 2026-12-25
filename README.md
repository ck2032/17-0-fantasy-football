# 17-0 fantasy football

Spin a team and a decade, draft one real player per spin, fill QB, 2 RB, 3 WR, TE, D/ST and K, then play 17 weeks.

Run locally:

```bash
python3 -m http.server 8000
```

Edit the files in `src/`; the copies in the repository root are the built website.

- `index.html`, `style.css`, `game.js`: the game, no build step
- `leaderboard.js`: player profiles (email and password), guest play and the shared leaderboard
- `preview.js`: stand-in for accounts and storage, used only by `scripts/build_preview.py OUT_DIR`
- `data/players.json`: one row per player's best season for a franchise and decade:
  `[name, pos, franchise, decade, season, games, standard pts/game, PPR pts/game, stats, estimate flag]`
  (flags: `k` no field goal distances, `t` derived return TDs, `d` season-total defense)
- `scripts/build_data.py RAW_DIR`: rebuilds the data (needs pandas). RAW_DIR holds:
  - `wk/YEAR.csv`, `tm/YEAR.csv` (1999-2025) and `games.csv`: nflverse-data releases `stats_player_week`, `stats_team_week`, `schedules`
  - `gh/data`: github.com/fantasydatapros/data (1970-1998 player and defense season totals)
  - `gh/y_NFL-data-hacking`: github.com/kamath/NFL-data-hacking (NFL.com career stats: kickers, returns, trade splits)
  - `gh/nfl-data`: github.com/ColeBallard/nfl-data (box scores from 1978)

## Website version

`src/web/` holds what the standalone site adds: Firebase config, storage adapter, database rules and the vendored Firebase 13.5.1 files.

1. Put the project's `firebaseConfig` values in `src/web/config.js`.
2. Publish `src/web/database.rules.json` under Realtime Database > Rules, and enable Email/Password sign-in under Authentication. Keep Anonymous on until players from before profiles have added an email.
3. Build the site into the repository root, which GitHub Pages serves:

```bash
python3 scripts/build_site.py
```
