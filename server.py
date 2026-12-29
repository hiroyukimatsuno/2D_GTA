#!/usr/bin/env python3
"""Local dev static server with Cache-Control: no-store so ES module edits reload immediately."""
import http.server
import socket
import os

PORT = 8780
DIR = os.path.dirname(os.path.abspath(__file__))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIR, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()


class DualStackServer(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


if __name__ == "__main__":
    with DualStackServer(("::", PORT), NoCacheHandler) as httpd:
        print(f"Serving {DIR} at http://localhost:{PORT} (no-cache, dual-stack)", flush=True)
        httpd.serve_forever()
