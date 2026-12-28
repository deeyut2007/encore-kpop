import json,sys,base64,shutil
from pathlib import Path
root=Path(__file__).resolve().parent.parent
cloud=Path(sys.argv[1]).resolve()
web=root/'web'
assets={}
for k,t in [('index.html','text/html; charset=utf-8'),('style.css','text/css; charset=utf-8'),('data.js','text/javascript; charset=utf-8'),('app.js','text/javascript; charset=utf-8'),('manifest.webmanifest','application/manifest+json'),('icon.png','image/png')]:
 f=web/k;assets['/'+k]=[t,f.read_text() if k!='icon.png' else base64.b64encode(f.read_bytes()).decode()]
seed=json.loads(assets['/data.js'][1][12:-1])
dest=cloud/'dist/server';dest.mkdir(exist_ok=True,parents=True)
shutil.copytree(root/'hosting/drizzle',cloud/'drizzle',dirs_exist_ok=True)
m=cloud/'.openai/hosting.json'
info=json.loads(m.read_text());info.pop('static',None);info['d1']='DB'
m.write_text(json.dumps(info,indent=2))
(dest/'index.js').write_text('const assets='+json.dumps(assets,ensure_ascii=False)+';\nconst seed='+json.dumps(seed,ensure_ascii=False)+';\n'+(root/'hosting/worker.mjs').read_text())
