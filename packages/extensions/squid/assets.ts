export const squidDockerfile = `FROM ubuntu:24.04

RUN apt-get update && \\
    apt-get install -y --no-install-recommends squid ca-certificates && \\
    rm -rf /var/lib/apt/lists/*

COPY squid.conf /etc/squid/squid.conf
COPY allowed-domains.txt /etc/squid/allowed-domains.txt
COPY allowed-ips.txt /etc/squid/allowed-ips.txt
COPY start.sh /start.sh
RUN chmod +x /start.sh

CMD ["/start.sh"]
`;

export const squidConfig = `http_port 3128
visible_hostname agent-squid
pid_filename /run/squid/squid.pid

# Restrict traffic to common web ports.
acl SSL_ports port 443
acl Safe_ports port 80
acl Safe_ports port 443
acl Safe_ports port 10555
acl CONNECT method CONNECT

# Explicit allowlists for destinations.
acl allowed_domains dstdomain "/etc/squid/allowed-domains.txt"
acl allowed_ips dst "/etc/squid/allowed-ips.txt"

# Accept clients only from private Docker ranges.
acl agent_clients src 10.0.0.0/8
acl agent_clients src 172.16.0.0/12
acl agent_clients src 192.168.0.0/16

http_access deny !Safe_ports
http_access deny CONNECT !SSL_ports

http_access allow agent_clients allowed_domains
http_access allow agent_clients allowed_ips
http_access deny all

# Proxy-only mode; no local content cache.
cache deny all
cache_dir null /tmp
access_log stdio:/var/log/squid/access.log
`;

export const squidStartScript = `#!/usr/bin/env bash
set -euo pipefail

mkdir -p /run/squid /var/log/squid /var/spool/squid
chown -R proxy:proxy /run/squid /var/log/squid /var/spool/squid

exec squid -N -f /etc/squid/squid.conf
`;
