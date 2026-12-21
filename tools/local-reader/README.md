# PocketPal Local Reader V4

This optional gateway forwards searches to your existing SearXNG instance and
extracts bounded text from public HTTP(S) pages. It does not modify SearXNG.
No pip packages, external page-reader API, cookies or JavaScript execution.
The application will continue to work with a direct SearXNG URL for /web;
full page reading requires the gateway.

## Deployment (Linux, Python 3.10+)
Use a separate unprivileged Debian LXC with its own LAN IPv4 address. Do not
run it as root or on the Proxmox hypervisor. Keep it on a trusted LAN and do
not publish the port to the internet. The client allowlist is IP-based, not
cryptographic authentication; restrict access to your phone's reserved IP
(/32) with host/network firewall rules as well. Plain HTTP on a LAN does not
provide confidentiality from other network participants.

Copy gateway.py to /opt/pocketpal-reader/gateway.py, owned by root and not
writable by the service. Replace the three example IPs below before starting:
gateway = address of this LXC; phone = IP of your phone on Wi-Fi;
upstream = the existing SearXNG container (192.168.40.233:8080).

Example systemd unit /etc/systemd/system/pocketpal-reader.service:

    [Unit]
    Description=PocketPal local search and reader
    After=network-online.target
    Wants=network-online.target

    [Service]
    Type=simple
    DynamicUser=yes
    ExecStart=/usr/bin/python3 /opt/pocketpal-reader/gateway.py --bind 192.168.40.234 --port 8081 --allow 192.168.40.50/32 --upstream http://192.168.40.233:8080
    NoNewPrivileges=yes
    PrivateTmp=yes
    ProtectSystem=strict
    ProtectHome=yes
    MemoryMax=128M
    TasksMax=24
    Restart=on-failure

    [Install]
    WantedBy=multi-user.target

Then run systemctl daemon-reload and systemctl enable --now pocketpal-reader.
From the allowed phone test /health before changing PocketPal's SearXNG
Server URL to the gateway's LAN address and port 8081. No other change is
needed for searching. Enable the Read URL talent for /research.

Tests: python3 -m unittest -v test_gateway.py (from this directory).
The reader refuses private/non-global DNS answers, pins IPv4 connections,
checks redirects, validates TLS, limits payloads and forks at most four
concurrent requests with deadlines. Keep egress restrictions on the LXC
to defend in depth (only DNS and public HTTP(S), plus the fixed SearXNG
upstream). Public IPs routed into a private network via custom NAT are not
detectable by address validation alone. IPv6-only, JS-only, paywalled,
compressed-only and non-HTML/text pages may be unavailable.
Article extraction is heuristic, not a guarantee of complete content.
No independent fact checking, no persistent page cache or semantic ranking
is implemented here; the app labels retrieved snippets vs pages.
