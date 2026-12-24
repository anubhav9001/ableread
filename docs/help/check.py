"""Checks the help documents against the apps: every shortcut in the Windows menus and in-app help,
and every bold label among the apps' own words. Run from the project folder."""
import io, json, re, sys
rd = lambda p: io.open(p, encoding='utf-8').read()
win, andr = rd('docs/help/windows.md'), rd('docs/help/android.md')
main, html = rd('apps/desktop/src/main/main.ts'), rd('apps/desktop/src/renderer/index.html')
bad = 0
def norm(s):
    s = re.sub(r'<[^>]+>', '', s).replace('&amp;', '&').lower()
    s = s.replace('cmdorctrl', 'ctrl').replace('control', 'ctrl').replace('page down', 'pagedown').replace('page up', 'pageup')
    s = s.replace('right arrow', 'right').replace('left arrow', 'left').replace('comma', ',').replace('full stop', '.')
    return re.sub(r'\s+', '', s)
# menu: label -> accelerator
menu = {re.sub(r'[&…]', '', a).strip().lower(): norm(k) for a, k in re.findall(r"t\('((?:[^'\\]|\\.)*)'\), '[\w-]+', '([^']+)'\)", main)}
table = {}
for a, b in re.findall(r'^\| ([^|]+?) \| ([^|]+?) \|$', win.split('## Chapter 13')[1].split('## Chapter 14')[0], re.M):
    table[re.sub(r'[?]| \(.*\)', '', a).lower()] = norm(b)
for label, key in menu.items():
    label = label.replace('?', '').replace('reading commands', 'help: reading commands').replace('table of contents', 'contents')
    label = label.replace('ebraille: switch braille or print text', 'ebraille: braille or print text')
    got = table.get(label) or table.get(label + ' on or off')
    if got != key: bad += 1; print('menu:', label, key, 'document:', got)
known = norm(html.split('id="ui-help"')[1].split('</dialog>')[0]) + ' ' + ' '.join(menu.values())
# Zoom (main.ts, ROLE_KEYS), Settings tabs (tabs.ts) and the open table (renderer.ts, makeGrid), read by hand.
known += ' ctrl+plus ctrl+minus ctrl+0 ctrl+tab ctrl+home ctrl+end'
for s in sorted(set(re.findall(r'\b(?:Ctrl|Alt|Shift)\+(?:Shift\+)?(?:Page Down|Page Up|\w+|[=.\[\]])', win))):
    if norm(s) not in known: bad += 1; print('not in the app help:', s)
words = {re.sub(r'\{\w+\}', '', w).strip(' .…?:').lower() for w in json.load(io.open('locales/en.json', encoding='utf-8'))} if True else set()
html_words = re.sub(r'<[^>]+>', '\n', html).lower()
for name, doc in (('Windows', win), ('Android', andr)):
    for b in sorted(set(re.findall(r'\*\*([^*]+)\*\*', doc))):
        k = b.strip(' .…?:').lower()
        if k in ('what it does', 'when to use it', 'shortcut', 'how to use it'): continue
        if k not in words and not (name == 'Windows' and k in html_words): print(name, 'label to look at:', b)
print('problems:', bad); sys.exit(bool(bad))
