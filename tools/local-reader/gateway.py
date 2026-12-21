#!/usr/bin/env python3
"""LAN-only SearXNG gateway with an IPv4-pinned, public-web-only text reader.

Linux / Python 3.10+, standard library only. Does not run JS or forward cookies,
credentials, or arbitrary request headers. Deploy as an unprivileged service.
"""
import argparse
import http.client
import ipaddress
import json
import re
import signal
import socket
import socketserver
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlencode, urljoin, urlsplit, quote, parse_qs

MAX_HTML = 1_500_000
MAX_SEARCH = 1_500_000
MAX_TEXT = 60_000
REDIRECTS = {301, 302, 303, 307, 308}
SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "aside", "form", "template", "iframe"}
BLOCKS = {"p", "li", "h1", "h2", "h3", "h4", "blockquote", "pre", "td", "title"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


def public_ipv4(host, port):
    """Reject *all* mixed private/public DNS answers; pin the actual connection."""
    infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
    addresses = sorted({info[4][0] for info in infos})
    if not addresses:
        raise ValueError("no IPv4 address")
    for addr in addresses:
        ip = ipaddress.IPv4Address(addr)
        if not ip.is_global or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            raise ValueError("non-public destination")
    return addresses[0]


def parse_public_url(raw):
    if not isinstance(raw, str) or not 1 <= len(raw) <= 2048 or re.search(r"[\x00-\x20\x7f\\]", raw):
        raise ValueError("invalid URL")
    u = urlsplit(raw)
    if u.scheme not in {"http", "https"} or not u.hostname or u.username is not None or u.password is not None:
        raise ValueError("only public HTTP(S) URLs without credentials")
    host = u.hostname.encode("idna").decode("ascii")
    if not re.fullmatch(r"[a-zA-Z0-9.-]{1,253}", host):
        raise ValueError("invalid IPv4 hostname")
    port = 443 if u.scheme == "https" else 80
    if u.port is not None and u.port != port:
        raise ValueError("nonstandard port")
    return u, host, port


def open_public(raw):
    u, host, port = parse_public_url(raw)
    ip = public_ipv4(host, port)
    cls = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
    conn = cls(host, port, timeout=8)
    # Keep the original host for Host, TLS SNI and certificate checks, but
    # dial the already checked literal IPv4. No second DNS lookup of the host.
    conn._create_connection = lambda _addr, timeout, source: socket.create_connection(
        (ip, port), timeout, source
    )
    path = quote(u.path or "/", safe="/%:@!$&'()*+,;=-._~")
    if u.query:
        path += "?" + quote(u.query, safe="/?%:@!$&'()*+,;=-._~")
    try:
        conn.request("GET", path, headers={
            "User-Agent": "PocketPalLocalReader/4", "Accept": "text/html,text/plain",
            "Accept-Encoding": "identity", "Connection": "close"
        })
        return conn, conn.getresponse()
    except Exception:
        conn.close()
        raise


def read_bounded(resp, limit):
    if resp.getheader("Content-Encoding", "identity").lower().strip() != "identity":
        raise ValueError("compressed response not supported")
    size = resp.getheader("Content-Length")
    if size is not None and int(size) > limit:
        raise ValueError("response too large")
    data = resp.read(limit + 1)
    if len(data) > limit:
        raise ValueError("response too large")
    return data


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.parts = []
        self.title = []
        self.main = []

    def handle_starttag(self, tag, attrs):
        if tag not in VOID and len(self.stack) < 512:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.stack:
            i = len(self.stack) - 1 - self.stack[::-1].index(tag)
            del self.stack[i:]

    def handle_data(self, data):
        if any(t in SKIP for t in self.stack):
            return
        text = " ".join(data.split())
        if not text:
            return
        if "title" in self.stack:
            self.title.append(text)
        elif any(t in BLOCKS for t in self.stack):
            self.parts.append(text)
            if "article" in self.stack or "main" in self.stack:
                self.main.append(text)


def page_text(data, mime, charset):
    # HTML encodings are untrusted; a small explicit allowlist is sufficient.
    if charset not in {"utf-8", "utf8", "ascii", "iso-8859-1", "windows-1252", "latin-1", "cp1252"}:
        charset = "utf-8"
    decoded = data.decode(charset, errors="replace")
    if mime == "text/plain":
        return "", decoded[:MAX_TEXT].strip()
    parser = PageParser()
    parser.feed(decoded)
    main = " ".join(parser.main)
    text = main if len(main) >= 300 else " ".join(parser.parts)
    return " ".join(parser.title)[:300], text[:MAX_TEXT].strip()


def read_page(raw):
    current = raw
    for hop in range(4):
        conn, resp = open_public(current)
        try:
            if resp.status in REDIRECTS:
                location = resp.getheader("Location")
                if not location or hop == 3:
                    raise ValueError("redirect limit")
                target = urljoin(current, location)
                parse_public_url(target)
                if urlsplit(current).scheme == "https" and urlsplit(target).scheme != "https":
                    raise ValueError("HTTPS downgrade")
                current = target
                continue
            if resp.status != 200:
                raise ValueError("upstream refused")
            mime = resp.headers.get_content_type()
            if mime not in {"text/html", "text/plain", "application/xhtml+xml"}:
                raise ValueError("not a readable text document")
            data = read_bounded(resp, MAX_HTML)
            title, text = page_text(data, mime, resp.headers.get_content_charset() or "utf-8")
            if not text:
                raise ValueError("empty page")
            return {"url": raw, "title": title, "text": text}
        finally:
            conn.close()
    raise ValueError("redirect limit")


class Server(socketserver.ForkingMixIn, HTTPServer):
    max_children = 4
    request_queue_size = 8
    allow_reuse_address = True

    def verify_request(self, request, address):
        return any(ipaddress.ip_address(address[0]) in net for net in self.allowed)

    def finish_request(self, request, address):
        signal.alarm(32)
        request.settimeout(8)
        try:
            super().finish_request(request, address)
        finally:
            signal.alarm(0)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # do not log search queries, URLs or document contents

    def send_json(self, status, data):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        u = urlsplit(self.path)
        if u.path == "/health" and not u.query:
            self.send_json(200, {"status": "ok", "reader": 4})
            return
        if u.path != "/search" or len(self.path) > 4096:
            self.send_json(404, {"error": "not found"})
            return
        try:
            params = parse_qs(u.query, max_num_fields=8, strict_parsing=True)
            query = params.get("q", [""])[0]
            if not 1 <= len(query) <= 500:
                raise ValueError("invalid query")
            opts = {"q": query, "format": "json"}
            for key, valid in {
                "language": {"es", "en", "all"},
                "time_range": {"day", "week", "month", "year"},
                "categories": {"general", "news"},
            }.items():
                if params.get(key, [""])[0] in valid:
                    opts[key] = params[key][0]
            upstream = self.server.upstream
            cls = http.client.HTTPSConnection if upstream.scheme == "https" else http.client.HTTPConnection
            conn = cls(upstream.hostname, upstream.port, timeout=25)
            try:
                conn.request("GET", upstream.path.rstrip("/") + "/search?" + urlencode(opts),
                             headers={"Accept": "application/json", "Accept-Encoding": "identity"})
                resp = conn.getresponse()
                if resp.status != 200:
                    raise ValueError("SearXNG upstream error")
                raw = read_bounded(resp, MAX_SEARCH)
                result = json.loads(raw)
                if not isinstance(result.get("results"), list):
                    raise ValueError("invalid upstream response")
                self.send_json(200, {"results": result["results"][:50]})
            finally:
                conn.close()
        except (ValueError, OSError, http.client.HTTPException, AttributeError):
            self.send_json(502, {"error": "search unavailable"})

    def do_POST(self):
        if self.path != "/read":
            self.send_json(404, {"error": "not found"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 4096 or self.headers.get("Transfer-Encoding"):
                raise ValueError("invalid body")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict) or set(data) != {"url"}:
                raise ValueError("invalid arguments")
            self.send_json(200, read_page(data["url"]))
        except (ValueError, OSError, http.client.HTTPException, UnicodeError):
            self.send_json(502, {"error": "reader rejected URL or could not fetch text"})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--bind", required=True, help="LAN IPv4 address of this LXC (not 0.0.0.0)")
    p.add_argument("--port", type=int, default=8081)
    p.add_argument("--allow", required=True, action="append", help="Allowed client IPv4 or CIDR, preferably phone /32")
    p.add_argument("--upstream", required=True, help="Fixed SearXNG base URL")
    args = p.parse_args()
    bind = ipaddress.IPv4Address(args.bind)
    if bind.is_global or bind.is_unspecified or bind.is_multicast or bind.is_loopback:
        p.error("bind must be the gateway's LAN address")
    allowed = [ipaddress.IPv4Network(addr, strict=False) for addr in args.allow]
    if any(net.prefixlen < 24 or not net.is_private for net in allowed):
        p.error("allow a private LAN client or subnet of /24 or narrower")
    upstream = urlsplit(args.upstream)
    if upstream.scheme not in {"http", "https"} or not upstream.hostname or upstream.username is not None or upstream.password is not None or upstream.query or upstream.fragment:
        p.error("invalid upstream URL")
    with Server((str(bind), args.port), Handler) as server:
        server.allowed = allowed
        server.upstream = upstream
        server.serve_forever()


if __name__ == "__main__":
    main()
