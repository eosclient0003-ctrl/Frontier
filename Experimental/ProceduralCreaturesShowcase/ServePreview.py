#!/usr/bin/env python3
"""Preview HTTP server for Experimental/ProceduralCreaturesShowcase."""

import argparse
import http.server
import os
import pathlib
import socketserver

HERE = pathlib.Path(__file__).resolve().parent
EXPERIMENTAL_ROOT = HERE.parent


class PreviewRequestHandler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean in ("/", "/index.html"):
            return str(HERE / "index.html")
        if clean.startswith("/vendor/controls/"):
            return str(EXPERIMENTAL_ROOT / "CityBlockStudio" / "Vendor" / clean[len("/vendor/controls/"):])
        if clean.startswith("/vendor/"):
            return str(EXPERIMENTAL_ROOT / "CityBlockStudio" / "Vendor" / clean[len("/vendor/"):])
        return str(HERE / clean.lstrip("/"))

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        pass


class ReusableTCPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8092)
    args = parser.parse_args()

    os.chdir(HERE)
    with ReusableTCPServer((args.host, args.port), PreviewRequestHandler) as httpd:
        print(
            f"[ProceduralCreaturesShowcase] Serving http://{args.host}:{args.port}/",
            flush=True,
        )
        httpd.serve_forever()


if __name__ == "__main__":
    main()
