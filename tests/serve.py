# 개발용 서버: 정적 파일 + 테스트 결과 받기(POST /__results)
import http.server, sys, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
os.chdir(ROOT)
OUT = os.path.join(ROOT, '.superpowers', 'last-test-results.txt')
class H(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        if self.path != '/__results':
            self.send_error(404); return
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        with open(OUT, 'wb') as f: f.write(body)
        self.send_response(204); self.end_headers()
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8765), H).serve_forever()
