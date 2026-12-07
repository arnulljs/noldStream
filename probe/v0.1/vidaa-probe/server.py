from http.server import HTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import json, os, datetime
os.chdir(Path(__file__).resolve().parent)
class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != '/report':
            self.send_error(404); return
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=1000000: raise ValueError('Invalid size')
            report=json.loads(self.rfile.read(n))
            Path('reports').mkdir(exist_ok=True)
            p=Path('reports')/(datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'.json')
            p.write_text(json.dumps(report,indent=2),encoding='utf-8')
            print('Saved',p,flush=True)
            self.send_response(200); self.end_headers(); self.wfile.write(b'OK')
        except Exception as e: self.send_error(400,str(e))
print('Open http://YOUR-PC-IP:8765/ on the TV. Ctrl+C to stop.',flush=True)
HTTPServer(('0.0.0.0',8765),Handler).serve_forever()
