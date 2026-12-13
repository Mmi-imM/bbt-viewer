# serve.py — 本地开发服务器(禁用浏览器缓存)
# 用法: python tools/serve.py [port]   (默认 8765,根目录 = web/)
# 所有响应带 Cache-Control: no-store,改动即时生效,无需手动清缓存。
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")


class NoStoreHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # 静默


if __name__ == "__main__":
    os.chdir(ROOT)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), NoStoreHandler).serve_forever()
