#!/usr/bin/env python3
"""Serve FortificationBuilder with /vendor/* mapped to ../CityBlockStudio/Vendor/*."""
import http.server
import os
import posixpath
import socketserver
import urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
VENDOR_ROOT = os.path.abspath(os.path.join(ROOT, "..", "CityBlockStudio", "Vendor"))


class FortHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        clean = urllib.parse.urlsplit(path).path
        clean = posixpath.normpath(urllib.parse.unquote(clean))
        if clean == "/vendor" or clean.startswith("/vendor/"):
            rel = clean[len("/vendor"):].lstrip("/")
            return os.path.join(VENDOR_ROOT, rel)
        rel = clean.lstrip("/")
        return os.path.join(ROOT, rel)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    with ReusableTCPServer(("0.0.0.0", 8093), FortHandler) as httpd:
        print("Serving FortificationBuilder at http://0.0.0.0:8093")
        httpd.serve_forever()
