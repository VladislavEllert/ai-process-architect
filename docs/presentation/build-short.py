# Собирает короткую версию для выступления short.html из слайдов index.html и short-slides.html:
#   python3 docs/presentation/build-short.py
# Порядок задаётся списком SLIDES: начало HTML-комментария перед слайдом.
import pathlib, re
here = pathlib.Path(__file__).parent
full = (here / 'index.html').read_text(encoding='utf-8')
extra = (here / 'short-slides.html').read_text(encoding='utf-8')

SLIDES = [
    '1. Обложка', '2. Команда', '3. Задача', 'Путь пользователя', 'Алгоритм анализа',
    'short: Цель – план', '10. Архитектура', '11. Качество', '12. Проверочный пакет жюри: цифры',
    'short: Демо', '13. Спасибо',
]

pattern = re.compile(r'<!-- ([^<>]*?) -->\s*(<section\b.*?</section>)', re.S)
found = {m.group(1): m.group(0) for m in pattern.finditer(full + extra)}
picked = []
for name in SLIDES:
    match = [k for k in found if k.startswith(name)]
    if len(match) != 1:
        raise SystemExit(f'Слайд «{name}»: найдено {len(match)} совпадений')
    picked.append(found[match[0]])

start = full.index('<div class="deck" id="deck">') + len('<div class="deck" id="deck">')
end = full.index('<p class="hint">')
html = full[:start] + '\n\n' + '\n\n'.join(picked) + '\n\n</div>\n' + full[end:]
html = html.replace('<title>AI Process Architect</title>', '<title>AI Process Architect – выступление</title>', 1)
(here / 'short.html').write_text(html, encoding='utf-8')
print('short.html:', len(picked), 'слайдов')
