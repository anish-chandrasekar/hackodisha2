"""Package the dashboard for offline use, with local PDF.js and fictional inputs."""
from pathlib import Path
import base64,json
ROOT=Path(__file__).resolve().parents[1]
def encode(f): return base64.b64encode(f.read_bytes()).decode('ascii')
def bundle():
    cases={key:[encode(ROOT/'samples'/folder/n) for n in ('kfs.pdf','agreement.pdf')]
        for key,folder in (('sample',''),('clean','clean'),('conflict','conflict'),('missing','missing'))}
    config=dict(cases=cases,pdf=encode(ROOT/'vendor/pdf.min.mjs'),worker=encode(ROOT/'vendor/pdf.worker.min.mjs'))
    def read(n): return (ROOT/'public'/n).read_text()
    html=read('index.html').replace('<link rel="stylesheet" href="app.css">','<style>'+read('app.css')+'</style>')
    html=html.replace('<script src="app.js"></script>','<script>window.KFS_FILES='+json.dumps(config)+';</script><script>'+read('app.js')+'</script>')
    (ROOT/'KFS-Proof-Dashboard.html').write_text(html)
if __name__=='__main__': bundle()
