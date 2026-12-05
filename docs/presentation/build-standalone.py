# Собирает один самодостаточный HTML (шрифты и картинки встроены): python3 docs/presentation/build-standalone.py
import base64, mimetypes, pathlib, re
here = pathlib.Path(__file__).parent
html = (here / 'index.html').read_text(encoding='utf-8')

def data_uri(rel):
    path = here / rel
    mime = mimetypes.guess_type(path.name)[0] or ('font/woff2' if path.suffix == '.woff2' else 'application/octet-stream')
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"

html = re.sub(r'url\((fonts/[^)]+)\)', lambda m: f'url({data_uri(m.group(1))})', html)
html = re.sub(r'data-img="(screens/[^"]+)"',
              lambda m: f'data-img="{data_uri(m.group(1))}"' if (here / m.group(1)).exists() else m.group(0), html)
out = here / 'presentation-standalone.html'
out.write_text(html, encoding='utf-8')
print(out.name, round(out.stat().st_size / 1e6, 1), 'MB')
