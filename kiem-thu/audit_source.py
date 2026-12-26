"""Kiểm tra tĩnh hỗ trợ đối chiếu 2.3; không thay cho chạy trình duyệt."""
from pathlib import Path
import re, json, sys
root = Path(__file__).resolve().parents[1]
app = root / 'BrewBox'
html = (app / 'index.html').read_text(encoding='utf-8')
js = '\n'.join(p.read_text(encoding='utf-8') for p in (app / 'js').glob('*.js'))
rows = json.loads((app / 'data/recipes.json').read_text(encoding='utf-8'))
fields = {'id','name','category','cuisine','time','difficulty','servings','favorite','ingredients'}
checks = {
 'Dataset >= 10, required fields': len(rows) >= 10 and all(fields <= r.keys() for r in rows),
 'No hardcoded recipe card': not re.search(r'class=["\']recipe-card(?:\s|["\'])', html),
 'defer scripts': all('defer' in tag for tag in re.findall(r'<script[^>]*src=[^>]*>',html)),
 'const/let, named functions >= 8': bool(re.search(r'\bconst\b',js) and re.search(r'\blet\b',js)) and len(re.findall(r'\bfunction\s+\w+\s*\(',js)) >= 8,
 'Strict comparison and branch': '===' in js and 'switch (' in js,
 'Array methods': all('.'+x+'(' in js for x in ['map','filter','find','reduce','sort']),
 'Object update': 'Object.assign(' in js and '...' in js,
 'DOM and escaping': all(x in js for x in ['querySelector','querySelectorAll','textContent','innerHTML','escapeHTML','classList','dataset']),
 'Five event types': all(re.search(r'addEventListener\([\'"]'+x+r'[\'"]',js) for x in ['click','input','change','submit','keydown']),
 'Delegation candidate >= 2': js.count('.closest(') >= 2,
 'Form validation structure': 'novalidate' in html and 'type="hidden"' in html and 'FormData(' in js and 'validateRecipe(' in js,
 'Fetch and storage': all(x in js for x in ['fetch(','async ','await ','res.ok','try {','catch','localStorage','JSON.stringify','JSON.parse']),
 'Responsive rules': '@media' in (app/'styles.css').read_text(encoding='utf-8'),
}
for name, ok in checks.items(): print(('PASS' if ok else 'CHECK') + '  ' + name)
print(f'{sum(checks.values())}/{len(checks)} static checks. Browser behavior, API and Console need separate testing.')
sys.exit(0 if all(checks.values()) else 1)
