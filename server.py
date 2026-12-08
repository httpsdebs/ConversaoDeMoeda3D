from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 8090), handler) as server:
        print("Câmbio 3D · http://localhost:8090/", flush=True)
        server.serve_forever()
