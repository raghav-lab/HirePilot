"""Generate a local Chrome extension restricted to the user's own deployment."""
from pathlib import Path
import sys,re,json,shutil
root=Path(__file__).resolve().parent
url=sys.argv[1].rstrip('/') if len(sys.argv)>1 else input('Paste your own HTTPS site origin without a path: ').strip().rstrip('/')
if not re.fullmatch(r'https://[a-z0-9-]+(?:\.[a-z0-9-]+)+',url): raise SystemExit('Use an HTTPS origin without paths or parameters.')
dest=root/'private'/'chrome'
shutil.copytree(root/'extension',dest,dirs_exist_ok=True)
old='https://hirepilot-workspace-rc27.appreciativesycamore512.chatgpt.site'
for f in ['background.js','popup.js','manifest.json']:
 p=dest/f
 assert old in p.read_text()
 p.write_text(p.read_text().replace(old,url))
print('Load this folder in chrome://extensions:',dest)
