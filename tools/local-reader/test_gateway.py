import socket
import unittest
from unittest.mock import patch, MagicMock
import gateway as g


def address(ip):
    return (socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443))


class SecurityTests(unittest.TestCase):
    def test_reject_schemes_credentials_ports(self):
        for url in ["file:///etc/passwd", "http://user@a.com", "http://a.com:8080",
                    "http://a.com\\evil", "http://a.com/\n", "http://[::1]"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                g.parse_public_url(url)

    def test_private_or_mixed_dns_answers(self):
        for ip in ["127.0.0.1", "192.168.40.233", "169.254.169.254", "100.64.0.1",
                   "224.0.0.1", "0.0.0.0", "10.0.0.1", "198.18.0.1"]:
            with self.subTest(ip=ip), patch.object(g.socket, "getaddrinfo", return_value=[address(ip), address("8.8.8.8")]), self.assertRaises(ValueError):
                g.public_ipv4("example.com", 443)

    def test_pinned_connection(self):
        connection = MagicMock()
        with patch.object(g, "public_ipv4", return_value="8.8.8.8"), patch.object(g.http.client, "HTTPSConnection", return_value=connection) as https, patch.object(g.socket, "create_connection") as dial:
            g.open_public("https://example.com/page")
            https.assert_called_once_with("example.com", 443, timeout=8)
            connection._create_connection(("example.com", 443), 8, None)
            dial.assert_called_once_with(("8.8.8.8", 443), 8, None)

    def test_redirect_is_rechecked_and_connection_closed(self):
        conn, resp = MagicMock(), MagicMock()
        resp.status = 302
        resp.getheader.return_value = "http://169.254.169.254/"
        with patch.object(g, "open_public", return_value=(conn, resp)) as fetch:
            with self.assertRaises(ValueError):
                g.read_page("https://example.com/")
            fetch.assert_called_once()
            conn.close.assert_called_once()

    def test_http_redirect_to_private_rechecked(self):
        conn, resp = MagicMock(), MagicMock()
        resp.status = 302
        resp.getheader.return_value = "http://127.0.0.1/"
        real_open = g.open_public
        def fetch(url):
            return (conn, resp) if url == "http://example.com/" else real_open(url)
        with patch.object(g, "open_public", side_effect=fetch), patch.object(g.socket, "getaddrinfo", return_value=[address("127.0.0.1")]):
            with self.assertRaises(ValueError):
                g.read_page("http://example.com/")

    def test_extract_and_bound_text(self):
        title, text = g.page_text(b"<title>Article</title><script>bad</script><nav><p>menu</p></nav><article><p>Hello world</p></article>", "text/html", "utf-8")
        self.assertEqual((title, text), ("Article", "Hello world"))
        resp = MagicMock()
        resp.getheader.side_effect = lambda k, d=None: "identity" if k == "Content-Encoding" else None
        resp.read.return_value = b"123456"
        with self.assertRaises(ValueError):
            g.read_bounded(resp, 5)


if __name__ == "__main__":
    unittest.main()
