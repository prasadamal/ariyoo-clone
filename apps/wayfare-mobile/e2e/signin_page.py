#!/usr/bin/env python3
"""Stands in for Google in the sign-in checks: /start has a link to tap, which redirects (302) to
the real apps/corporate-web/wayfare/google/ page with an answer after the #, as Google does."""
import http.server, os, sys

PORT, STATE = int(sys.argv[2]), sys.argv[3]
TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJjaGVjayJ9.c2lnbmF0dXJl'


class Site(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/start':
            body = b'<!doctype html><meta name=viewport content="width=device-width"><h1><a href="/choose">Choose this account</a></h1>'
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == '/choose':
            self.send_response(302)
            self.send_header('Location', f'/wayfare/google/#state={STATE}&id_token={TOKEN}&authuser=0')
            self.end_headers()
        else:
            super().do_GET()


os.chdir(sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Site).serve_forever()
