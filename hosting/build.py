import json, pathlib, sys
here=pathlib.Path(__file__).resolve().parent
assets={'/'+p.name:p.read_text() for p in (here.parent/'web').iterdir() if p.is_file()}
import base64,io,zipfile
buf=io.BytesIO()
with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED) as archive:
 for name in ['manifest.json','action.js','bridge.js','background.js','popup.html','popup.js','receipt.js','queue.js']:
  archive.writestr(name,(here.parent/'extension'/name).read_bytes())
assets['/HirePilot-0.8.0.zip']=base64.b64encode(buf.getvalue()).decode()
pathlib.Path(sys.argv[1]).write_text('const assets='+json.dumps(assets)+';\n'+(here/'service.mjs').read_text())
