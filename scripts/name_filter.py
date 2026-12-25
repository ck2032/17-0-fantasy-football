"""Writes the username filter into src/leaderboard.js and src/web/database.rules.json, so the page and the database block the same names.
The lists hold racist and religious slurs and hate references, only so that they can be blocked. Usage: python3 scripts/name_filter.py"""
import json, os, re
R = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src')
LOOK = {'a': '[a4]', 'e': '[e3]', 'i': '[i1l]', 'o': '[o0]', 's': '[s5z]', 'g': '[g9q]', 't': '[t7]'}      # common stand-ins
# blocked anywhere in a name. A capital G asks for a doubled g, so Niger and Nigel stay allowed; a space may be there or not
ANY = ['niGer', 'niGa', 'niGu', 'niGlet', 'kkk', 'ku klux', 'wet back', 'towel head', 'rag head', 'sand monkey', 'porch monkey', 'jungle bunny', 'jungle monkey', 'cotton pick', 'pickaninny', 'zipper head',
       'kaffir', 'mud slime', 'christ killer', 'camel jockey', 'slant ey', 'hitler', 'sieg heil', 'white power', 'white pride', 'white supremac', 'aryan nation', 'aryan brother', 'holocaust', 'auschwitz', 'swastika',
       'slave owner', 'slave master', 'gas the jews', 'jew killer']
# blocked only as a whole word, because they sit inside ordinary ones: raccoon, spicy, Ashkenazi, Japan
WORD = ['coon', 'spic', 'spick', 'chink', 'gook', 'jap', 'kike', 'paki', 'wop', 'dago', 'beaner', 'heeb', 'yid', 'negro', 'squaw', 'darkie', 'darky', 'muzzie', 'nazi', 'gringo', 'injun', 'jigaboo']
VERB = 'kill|hate|fuck|fuk|gas|lynch|burn|deathto|death to|stupid|dirty|filthy'
GROUP = 'jew|muslim|islam|christian|catholic|hindu|sikh|buddhist|mormon|black|white|asian|mexican|latino|hispanic|african|arab|indian|chinese|immigrant'
def letters(w, gap=''):
    if gap: return gap.join(('[g9q]' + gap + '[g9q]' if c == 'G' else LOOK.get(c, c)) + '+' for c in w if c != ' ')
    return ''.join('[^a-z0-9]*' if c == ' ' else ('[g9q][g9q]' if c == 'G' else LOOK.get(c, c)) + '+' for c in w)
GAP = '[^a-z0-9]+'
def group(words, spaced): return '(' + '|'.join(letters(w, GAP if spaced else '') for w in words) + ')'
PATTERNS = [group(ANY, False), '[^a-z0-9]' + group(ANY, True) + '[^a-z0-9]', '[^a-z]' + group(WORD, False) + '[s5z]?[^a-z]', '[^a-z0-9]' + group(WORD, True) + '[^a-z0-9]',
            f'[^a-z]({VERB})(s|ed|ing)?[^a-z]*(the|all|all the)?[^a-z]*({GROUP})(s|es)?[^a-z]', f'[^a-z]({GROUP})s?[^a-z]*(killer|hater|must die|should die)']
def swap(path, pattern, new):
    s = open(path).read(); s, n = re.subn(pattern, lambda m: new, s); assert n == 1, (path, n); open(path, 'w').write(s)
if __name__ == '__main__':
    swap(f'{R}/leaderboard.js', r'const SLURS = \[.*\];', 'const SLURS = [' + ', '.join(f'/{p}/' for p in PATTERNS) + '];')
    base = "newData.isString() && newData.val().length >= 2 && newData.val().length <= 40 && newData.val().matches(/^[^<>]+$/) && !newData.val().contains('  ') && !newData.val().beginsWith(' ') && !newData.val().endsWith(' ')"
    rule = base + ''.join(f" && !(' ' + newData.val().toLowerCase() + ' ').matches(/{p}/)" for p in PATTERNS)
    swap(f'{R}/web/database.rules.json', r'"name": \{ "\.validate": ".*" \},', '"name": { ".validate": ' + json.dumps(rule) + ' },')
    print('name filter written,', sum(map(len, PATTERNS)), 'characters')
