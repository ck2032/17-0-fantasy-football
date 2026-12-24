"""Builds data/players.json from public NFL datasets.

Usage: python3 scripts/build_data.py RAW_DIR      (see README for what RAW_DIR holds)

1999-2025 comes from nflverse weekly stats; 1970-1998 from season totals.
Every season is scored with ESPN standard rules (PPR kept alongside).
"""
import glob, json, math, os, re, sys
from collections import defaultdict
import pandas as pd

RAW = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'data')
FDP, NFLCOM, BOX = f'{RAW}/gh/data', f'{RAW}/gh/y_NFL-data-hacking', f'{RAW}/gh/nfl-data'

FR = {  # franchise id -> nickname used in the raw files
 'ARI':'Cardinals','ATL':'Falcons','BAL':'Ravens','BUF':'Bills','CAR':'Panthers','CHI':'Bears','CIN':'Bengals',
 'CLE':'Browns','DAL':'Cowboys','DEN':'Broncos','DET':'Lions','GB':'Packers','HOU':'Texans','IND':'Colts',
 'JAX':'Jaguars','KC':'Chiefs','LAC':'Chargers','LAR':'Rams','LV':'Raiders','MIA':'Dolphins','MIN':'Vikings',
 'NE':'Patriots','NO':'Saints','NYG':'Giants','NYJ':'Jets','PHI':'Eagles','PIT':'Steelers','SEA':'Seahawks',
 'SF':'49ers','TB':'Buccaneers','TEN':'Titans','WAS':'Commanders'}
NICK = {v: k for k, v in FR.items()} | {'Oilers':'TEN','Redskins':'WAS','Team':'WAS'}
def fr_name(n):                      # "Houston Oilers" -> TEN
    return NICK.get(str(n).split()[-1])
PFR = {'CRD':'ARI','PHO':'ARI','GNB':'GB','KAN':'KC','NOR':'NO','NWE':'NE','BOS':'NE','SFO':'SF','TAM':'TB','SDG':'LAC',
       'RAM':'LAR','RAI':'LV','OAK':'LV','LVR':'LV','CLT':'IND','OTI':'TEN','RAV':'BAL'}
def fr_pfr(t, y):                    # abbreviations reused by different franchises
    if t == 'STL': return 'ARI' if y < 1988 else 'LAR'
    if t == 'BAL': return 'IND' if y < 1984 else 'BAL'
    if t == 'HOU': return 'TEN' if y < 1997 else 'HOU'
    t = PFR.get(t, t)
    return t if t in FR else None
NV = {'LA':'LAR','STL':'LAR','SD':'LAC','OAK':'LV'}
def fr_nv(t): return NV.get(t, t)

SEASON = lambda y: 14 if y < 1978 else 9 if y == 1982 else 15 if y == 1987 else 16 if y < 2021 else 17
num = lambda s: pd.to_numeric(s.astype(str).str.replace(',', ''), errors='coerce').fillna(0)

# ---------- ESPN standard scoring ----------
def pa_pts(p): return 5 if p < 1 else 4 if p < 7 else 3 if p < 14 else 1 if p < 18 else 0 if p < 28 else -1 if p < 35 else -3 if p < 46 else -5
def ya_pts(y): return 5 if y < 100 else 3 if y < 200 else 2 if y < 300 else 0 if y < 350 else -1 if y < 400 else -3 if y < 450 else -5 if y < 500 else -6 if y < 550 else -7
def off_pts(py, ptd, i, ry, rtd, cy, ctd, fl, two=0, rettd=0):
    return py*.04 + ptd*4 - i*2 + ry*.1 + rtd*6 + cy*.1 + ctd*6 - fl*2 + two*2 + rettd*6

rows = []   # one row per player-season-team
def add(name, pos, fr, y, g, total, rec=0, est='', **st):
    if fr and g > 0:
        rows.append(dict(n=name, p=pos, f=fr, y=y, g=int(g), std=total/g, ppr=(total+rec)/g, e=est,
                         s={k: int(round(v)) for k, v in st.items() if v}))

# ---------- 1999-2025: nflverse weekly ----------
COLS = set('''player_id player_display_name position season week season_type team attempts passing_yards passing_tds passing_interceptions
 rushing_yards rushing_tds receiving_yards receiving_tds receptions rushing_fumbles_lost receiving_fumbles_lost sack_fumbles_lost
 passing_2pt_conversions rushing_2pt_conversions receiving_2pt_conversions special_teams_tds fg_made fg_att pat_made pat_att fg_made_0_19
 fg_made_20_29 fg_made_30_39 fg_made_40_49 fg_made_50_59 fg_made_60_'''.split())
wk = pd.concat([pd.read_csv(f, usecols=lambda c: c in COLS) for f in sorted(glob.glob(f'{RAW}/wk/*.csv'))])
wk = wk[(wk.season_type == 'REG') & wk.position.isin(['QB','RB','FB','HB','WR','TE','K','P'])].copy()
c = wk.select_dtypes('number').columns; wk[c] = wk[c].fillna(0)
wk['fr'] = wk.team.map(fr_nv)
wk['fl'] = wk.rushing_fumbles_lost + wk.receiving_fumbles_lost + wk.sack_fumbles_lost
wk['two'] = wk.passing_2pt_conversions + wk.rushing_2pt_conversions + wk.receiving_2pt_conversions
wk['off'] = off_pts(wk.passing_yards, wk.passing_tds, wk.passing_interceptions, wk.rushing_yards, wk.rushing_tds,
                    wk.receiving_yards, wk.receiving_tds, wk.fl, wk.two, wk.special_teams_tds)
wk['u40'] = wk.fg_made_0_19 + wk.fg_made_20_29 + wk.fg_made_30_39
wk['kick'] = wk.u40*3 + wk.fg_made_40_49*4 + wk.fg_made_50_59*5 + wk['fg_made_60_']*6 - (wk.fg_att - wk.fg_made) + wk.pat_made
wk['pos'] = wk.position.replace({'FB':'RB','HB':'RB'})
spread = defaultdict(list)
for (pid, y, fr), g in wk.groupby(['player_id', 'season', 'fr']):
    name = g.player_display_name.iloc[0]; pos = g.pos.iloc[0]
    if pos == 'K' or (pos == 'P' and g.fg_att.sum() > 8):
        g = g[(g.fg_att + g.pat_att) > 0]
        if len(g): add(name, 'K', fr, y, len(g), g.kick.sum(), fg=g.fg_made.sum(), fga=g.fg_att.sum(), xp=g.pat_made.sum(), f50=(g.fg_made_50_59+g.fg_made_60_).sum())
        if len(g) > 11: spread['K'].append((g.kick.mean(), g.kick.std()))
        continue
    if g.attempts.sum() >= 100: pos = 'QB'       # nflverse lists a player's latest position
    if pos not in ('QB','RB','WR','TE'): continue
    s = g.sum(numeric_only=True)
    add(name, pos, fr, y, len(g), s.off, s.receptions, py=s.passing_yards, pt=s.passing_tds, i=s.passing_interceptions,
        ry=s.rushing_yards, rt=s.rushing_tds, rc=s.receptions, cy=s.receiving_yards, ct=s.receiving_tds)
    if len(g) > 11 and s.off/len(g) > 5: spread[pos].append((g.off.mean(), g.off.std()))

tm = pd.concat([pd.read_csv(f) for f in sorted(glob.glob(f'{RAW}/tm/*.csv'))]); tm = tm[tm.season_type == 'REG']
c = tm.select_dtypes('number').columns; tm[c] = tm[c].fillna(0)
tm['yds'] = tm.passing_yards - tm.sack_yards_lost.abs() + tm.rushing_yards
# nflverse def_tds leaves out fumble-return TDs; take them from the player rows
fr_td = pd.concat([pd.read_csv(f, usecols=['season','week','team','fumble_recovery_tds','fumble_recovery_opp']) for f in sorted(glob.glob(f'{RAW}/wk/*.csv'))])
fr_td = fr_td[fr_td.fumble_recovery_opp > 0].groupby(['season','week','team']).fumble_recovery_tds.sum().rename('frtd').reset_index()
tm = tm.merge(fr_td, how='left', on=['season','week','team']); tm['frtd'] = tm.frtd.fillna(0)
tm['rtd'] = tm.def_tds + tm.frtd + tm.special_teams_tds
gm = pd.read_csv(f'{RAW}/games.csv', low_memory=False); gm = gm[(gm.game_type == 'REG') & gm.home_score.notna()]
score = {}
for r in gm.itertuples(): score[r.season, r.week, fr_nv(r.home_team)] = r.home_score; score[r.season, r.week, fr_nv(r.away_team)] = r.away_score
key = {(r.season, r.week, fr_nv(r.team)): r for r in tm.itertuples()}
dst = defaultdict(list)
for (y, w, fr), r in key.items():
    o = key.get((y, w, fr_nv(r.opponent_team)))
    if o is None or (y, w, fr_nv(r.opponent_team)) not in score: continue
    pa = max(0, score[y, w, fr_nv(r.opponent_team)] - 6*(o.def_tds + o.frtd))      # ESPN ignores points given up by your own offense
    blk = r.def_punt_blocks + r.def_pat_blocks + r.def_fg_blocks
    pts = r.def_sacks + 2*(r.def_interceptions + r.fumble_recovery_opp + r.def_safeties + blk) + 6*r.rtd + pa_pts(pa) + ya_pts(o.yds)
    dst[fr, y].append((pts, r.def_sacks, r.def_interceptions + r.fumble_recovery_opp, r.rtd, score[y, w, fr_nv(r.opponent_team)]))
for (fr, y), g in dst.items():
    t = [sum(x) for x in zip(*g)]
    add('', 'DST', fr, y, len(g), t[0], sk=t[1], to=t[2], td=t[3], pa=t[4]/len(g)*10)
    v = pd.Series([x[0] for x in g]); spread['DST'].append((v.mean(), v.std()))

# ---------- 1970-1998: season totals ----------
def nflcom(f):
    d = pd.read_csv(f'{NFLCOM}/Career_Stats_{f}.csv', na_values='--')
    d['nm'] = d.Name.str.split(', ').str[::-1].str.join(' '); d['fr'] = d.Team.map(fr_name)
    return d[d.Year.between(1970, 1998) & d.fr.notna()]
splits = defaultdict(lambda: defaultdict(float))
for f, cols in {'Passing': {'Passing Yards':'py','TD Passes':'pt','Ints':'i'}, 'Rushing': {'Rushing Yards':'ry','Rushing TDs':'rt'},
                'Receiving': {'Receptions':'rc','Receiving Yards':'cy','Receiving TDs':'ct'}}.items():
    d = nflcom(f)
    for c in cols: d[c] = num(d[c])
    for r in d.to_dict('records'):
        t = splits[r['nm'], r['Year'], r['fr']]; t['g'] = r['Games Played']
        for c, k in cols.items(): t[k] += r[c]
ret = defaultdict(float)
for f in ('Kick_Return', 'Punt_Return'):
    for r in nflcom(f).to_dict('records'):
        if r['Returns for TDs'] > 0: ret[r['nm'], r['Year'], r['fr']] += r['Returns for TDs']

yr = pd.concat([pd.read_csv(f'{FDP}/yearly/{y}.csv').assign(y=y) for y in range(1970, 1999)])
yr['n'] = yr.Player.str.replace(r'[*+]', '', regex=True).str.strip()
byname = defaultdict(list)
for (n, y, f), v in splits.items(): byname[n, y].append((f, v))
offtd = defaultdict(float)
for r in yr[(yr.Pos.isin(['QB','RB','WR','TE']))].to_dict('records'):
    y, n = r['y'], r['n']
    if str(r['Tm']).endswith('TM'):   # traded mid-season: use NFL.com's per-team splits
        parts = byname[n, y]
    else:
        parts = [(fr_pfr(r['Tm'], y), dict(g=r['G'], py=r['PassingYds'], pt=r['PassingTD'], i=r['Int'], ry=r['RushingYds'],
                 rt=r['RushingTD'], rc=r['Rec'], cy=r['ReceivingYds'], ct=r['ReceivingTD']))]
    # lost fumbles are only recorded from 1994; before that count half of all fumbles as lost
    fl = r['FumblesLost'] if y >= 1994 else r['Fumbles'] / 2
    for fr, v in parts:
        v = defaultdict(float, {k: (0 if pd.isna(x) else x) for k, x in v.items()})
        offtd[fr, y] += v['rt'] + v['ct']
        rt_ = ret[n, y, fr]
        tot = off_pts(v['py'], v['pt'], v['i'], v['ry'], v['rt'], v['cy'], v['ct'], (0 if pd.isna(fl) else fl)/len(parts), 0, rt_)
        add(n, r['Pos'], fr, y, v['g'], tot, v['rc'], **{k: v[k] for k in ('py','pt','i','ry','rt','rc','cy','ct')})

for r in nflcom('Field_Goal_Kickers').to_dict('records'):
    v = lambda c: 0 if pd.isna(r[c]) else float(str(r[c]).replace(',', ''))
    made, att, xp = v('FGs Made'), v('FGs Attempted'), v('Extra Points Made')
    if made + xp < 5: continue
    f4, f5 = v('FGs Made 40-49 Yards'), v('FGs Made 50+ Yards')
    known = r['Year'] >= 1991 and not pd.isna(r['FGs Made 30-39 Yards'])
    if not known:                     # no distances: 3 each, plus the season long we do know
        lg = v('Longest FG Made'); f5 = float(lg >= 50); f4 = float(40 <= lg < 50)
    add(r['nm'], 'K', r['fr'], r['Year'], r['Games Played'], made*3 + f4 + 2*f5 - (att-made) + xp,
        est='' if known else 'k', fg=made, fga=att, xp=xp, f50=f5)

# team defense 1978-1998, game by game from box scores
bx = pd.read_csv(f'{BOX}/historical-game-stats.csv', low_memory=False)
dt = pd.to_datetime(bx.date); bx['y'] = dt.dt.year - (dt.dt.month < 3)
bx = bx[(bx.postseason == 0) & bx.y.between(1978, 1998)]
part = lambda s, i: (lambda x: int(x[i]) if len(x) > i and x[i].isdigit() else 0)(str(s).split('-'))
g78 = defaultdict(list)
for r in bx.to_dict('records'):
    for me, op in (('home', 'away'), ('away', 'home')):
        pa, ya = float(r[f'{op}_score']), float(r[f'{op}_total_net_yards'])
        sk, it, fu = part(r[f'{op}_sacked-yds_lost'], 0), part(r[f'{op}_att-comp-int'], 2), part(r[f'{op}_fumbles-lost'], 1)
        blk = pd.to_numeric(r[f'{op}_had_blocked'], errors='coerce'); blk = 0 if pd.isna(blk) else blk
        fg = part(r[f'{me}_field_goals'], 0)
        g78[fr_name(r[f'{me}_team']), r['y']].append((sk + 2*(it+fu+blk) + pa_pts(pa) + ya_pts(ya), sk, it+fu, r[f'{me}_score'] - 3*fg, pa))
rtds = {}
for (fr, y), g in g78.items():
    t = [sum(x) for x in zip(*g)]; n = len(g)
    # return TDs = touchdowns implied by the scoreboard minus rushing and receiving TDs
    # (checked on 1999-2019, where the truth is known: r=0.98, 0.3 too high on average)
    td = min(11, max(0, round(t[3]/6.95 - offtd[fr, y]*n/SEASON(y) - .3))); rtds[fr, y] = td
    add('', 'DST', fr, y, n, t[0] + 6*td, est='t', sk=t[1], to=t[2], td=td, pa=t[4]/n*10)
print('return TD per team-season 78-98', pd.Series(rtds).describe().round(2).to_dict())

# team defense 1970-1977: season totals only; sacks and return TDs set to the 1978-80 league average
sk0 = sum(x[1] for (f, y), g in g78.items() if y < 1981 for x in g) / sum(len(g) for (f, y), g in g78.items() if y < 1981)
td0 = sum(v for (f, y), v in rtds.items() if y < 1981) / sum(len(g) for (f, y), g in g78.items() if y < 1981)
import random; rnd = random.Random(1); Z = [rnd.gauss(0, 1) for _ in range(4000)]
for y in range(1970, 1978):
    for r in pd.read_csv(f'{FDP}/defense/{y}.csv').to_dict('records'):
        fr = fr_name(r['Tm'])
        if not fr: continue
        p, q = r['PointsAllowed']/14, r['TotalYardsAllowed']/14
        tier = sum(pa_pts(max(0, p + z*9)) + ya_pts(max(0, q + z*75)) for z in Z)/len(Z)
        add('', 'DST', fr, y, 14, 14*(tier + sk0 + 6*td0) + 2*r['TO'], est='d', to=r['TO'], pa=p*10)

# ---------- outputs ----------
d = pd.DataFrame(rows); d['ok'] = d.g >= d.y.map(SEASON)*.6
d = d[d.ok].copy(); d['dec'] = d.y//10*10
FLOOR = {'QB': 6, 'RB': 3, 'WR': 3, 'TE': 2, 'K': 3, 'DST': -9}; CAP = {'QB': 8, 'RB': 14, 'WR': 16, 'TE': 8, 'K': 6, 'DST': 1}
keep = {}
for (f, dec, p), g in d.groupby(['f', 'dec', 'p']):
    if p == 'DST': g = g.assign(n='DST')
    names = {}
    for col in ('std', 'ppr'):
        for i, r in g.sort_values(col, ascending=False).drop_duplicates('n').head(CAP[p]).iterrows():
            if r[col] >= FLOOR[p]: names[i] = 1
    for i in names: keep[i] = 1
out = d.loc[list(keep)].sort_values(['f', 'dec', 'p', 'std'], ascending=[1, 1, 1, 0])
def rec(r):
    x = [r.n, r.p, r.f, int(r.dec), int(r.y), int(r.g), round(r.std, 2), round(r.ppr, 2), r.s]
    return x + [r.e] if r.e else x
def dump(path, L):
    open(f'{OUT}/{path}', 'w').write('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in L) + '\n]\n')
dump('players.json', [rec(r) for r in out.itertuples()])

for p, L in spread.items():           # weekly standard deviation as a line in the mean
    m = pd.DataFrame(L, columns=['m', 's']); b = m.m.cov(m.s)/m.m.var(); print(p, 'sd =', round(m.s.mean()-b*m.m.mean(), 2), '+', round(b, 3), '* mean')
