from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from datetime import datetime
import os,json,re
os.chdir(Path(__file__).resolve().parent)
class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != '/report': self.send_error(404); return
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<2000000: raise ValueError()
            data=json.loads(self.rfile.read(n)); Path('reports').mkdir(exist_ok=True)
            p=Path('reports')/(datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'.json'); p.write_text(json.dumps(data,indent=2)); print('Saved',p,flush=True)
        except Exception: self.send_error(400); return
        self.send_response(200); self.end_headers(); self.wfile.write(b'OK')
    def send_head(self):
        self.remaining=None
        p=Path(self.translate_path(self.path)); r=self.headers.get('Range')
        if not r or not p.is_file(): return super().send_head()
        size=p.stat().st_size; m=re.fullmatch(r'bytes=(\d*)-(\d*)',r)
        if not m or not any(m.groups()): self.send_error(416); return None
        a,b=m.groups(); start=int(a) if a else max(0,size-int(b)); end=min(size-1,int(b)) if a and b else size-1
        if start>end: self.send_response(416); self.send_header('Content-Range',f'bytes */{size}'); self.end_headers(); return None
        f=p.open('rb'); f.seek(start); self.remaining=end-start+1
        self.send_response(206); self.send_header('Content-Type',self.guess_type(str(p))); self.send_header('Content-Range',f'bytes {start}-{end}/{size}'); self.send_header('Content-Length',str(self.remaining)); self.send_header('Accept-Ranges','bytes'); self.end_headers(); return f
    def copyfile(self,source,output):
        if self.remaining is None: return super().copyfile(source,output)
        while self.remaining:
            b=source.read(min(65536,self.remaining))
            if not b: break
            output.write(b); self.remaining-=len(b)
    def end_headers(self):
        self.send_header('Cache-Control','no-store'); super().end_headers()
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.m3u8':'application/vnd.apple.mpegurl','.ts':'video/mp2t','.vtt':'text/vtt','.mp4':'video/mp4'}
if __name__=='__main__':
    print('VIDAA Probe v0.2: http://YOUR-LAPTOP-IP:8765/',flush=True)
    ThreadingHTTPServer(('0.0.0.0',8765),Handler).serve_forever()
