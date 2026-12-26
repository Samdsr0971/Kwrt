/* narcic-probe: bounded DNS/SOCKS acceptance probes for narcic-ctl.
 *
 * Why this exists (v1.0.37 hardware evidence): Kwrt BusyBox is built
 * without NC_EXTRA, so its nc is TCP-only "nc IP PORT" with no -w/-u
 * options at all. Every shell probe using `nc -w` / `nc -u -w` exited
 * instantly with a usage error (hidden by 2>/dev/null): all DNS
 * candidates len=0, carrier CONNECT rep=none, UDP ASSOCIATE none,
 * while curl DoH-JSON through the same SOCKS answered 200 and the
 * Psiphon/gool exit worked. Upstream was fine; probe transport was
 * not. This tiny static binary constructs the packets in C (no
 * printf octal, no nc options, no dd fill/EOF timing) and every
 * operation is hard-bounded by a millisecond timeout.
 *
 * Modes (exit 0 = real answer, 1 = bounded failure, one line out):
 *   dns-tcp       HOST PORT DOMAIN TIMEOUT_MS
 *   dns-udp       HOST PORT DOMAIN TIMEOUT_MS
 *   socks-connect SHOST SPORT TARGET_HOST TARGET_PORT TIMEOUT_MS
 *   socks-udp-dns SHOST SPORT DNS_IP DOMAIN TIMEOUT_MS
 */
#define _POSIX_C_SOURCE 200809L
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <poll.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

static long long now_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/* Wait until fd is ready for events or the deadline passes. */
static int wait_fd(int fd, short events, long long deadline) {
    for (;;) {
        long long left = deadline - now_ms();
        if (left <= 0) return -1;
        struct pollfd p = { .fd = fd, .events = events };
        int r = poll(&p, 1, left > 60000 ? 60000 : (int)left);
        if (r > 0) return 0;
        if (r == 0) return -1;
        if (errno != EINTR) return -1;
    }
}

static int tcp_connect(const char *host, int port, long long deadline) {
    struct sockaddr_in a;
    memset(&a, 0, sizeof a);
    a.sin_family = AF_INET;
    a.sin_port = htons((uint16_t)port);
    if (inet_pton(AF_INET, host, &a.sin_addr) != 1) return -2;
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return -1;
    int fl = fcntl(fd, F_GETFL, 0);
    fcntl(fd, F_SETFL, fl | O_NONBLOCK);
    int r = connect(fd, (struct sockaddr *)&a, sizeof a);
    if (r != 0) {
        if (errno != EINPROGRESS || wait_fd(fd, POLLOUT, deadline) != 0) {
            close(fd);
            return -1;
        }
        int err = 0;
        socklen_t el = sizeof err;
        if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &err, &el) != 0 || err != 0) {
            close(fd);
            return -1;
        }
    }
    fcntl(fd, F_SETFL, fl);
    return fd;
}

static int send_all(int fd, const unsigned char *buf, size_t len,
                    long long deadline) {
    size_t off = 0;
    while (off < len) {
        if (wait_fd(fd, POLLOUT, deadline) != 0) return -1;
        ssize_t n = send(fd, buf + off, len - off, 0);
        if (n > 0) { off += (size_t)n; continue; }
        if (n < 0 && (errno == EINTR || errno == EAGAIN)) continue;
        return -1;
    }
    return 0;
}

/* Read exactly len bytes (TCP) before deadline. */
static int recv_exact(int fd, unsigned char *buf, size_t len,
                      long long deadline) {
    size_t off = 0;
    while (off < len) {
        if (wait_fd(fd, POLLIN, deadline) != 0) return -1;
        ssize_t n = recv(fd, buf + off, len - off, 0);
        if (n > 0) { off += (size_t)n; continue; }
        if (n < 0 && (errno == EINTR || errno == EAGAIN)) continue;
        return -1;
    }
    return 0;
}

/* Build a real DNS A query: id 0x1234, RD, one question. */
static int build_query(const char *domain, unsigned char *buf, size_t cap) {
    if (cap < 12 + strlen(domain) + 6) return -1;
    memset(buf, 0, 12);
    buf[0] = 0x12; buf[1] = 0x34;          /* id */
    buf[2] = 0x01; buf[3] = 0x00;          /* RD */
    buf[4] = 0x00; buf[5] = 0x01;          /* qdcount=1 */
    size_t pos = 12;
    const char *p = domain;
    while (*p) {
        const char *dot = strchr(p, '.');
        size_t ll = dot ? (size_t)(dot - p) : strlen(p);
        if (ll == 0 || ll > 63) return -1;
        buf[pos++] = (unsigned char)ll;
        memcpy(buf + pos, p, ll);
        pos += ll;
        p += ll + (dot ? 1 : 0);
    }
    buf[pos++] = 0;                        /* root */
    buf[pos++] = 0; buf[pos++] = 1;        /* QTYPE A */
    buf[pos++] = 0; buf[pos++] = 1;        /* QCLASS IN */
    return (int)pos;
}

/* Validate a DNS answer: matching id, QR=1, rcode=0, ancount>=1. */
static int check_answer(const unsigned char *buf, int len, int *ancount,
                        int *rcode) {
    if (len < 12) return -1;
    if (buf[0] != 0x12 || buf[1] != 0x34) return -1;
    if (!(buf[2] & 0x80)) return -1;
    *rcode = buf[3] & 0x0f;
    *ancount = (buf[6] << 8) | buf[7];
    if (*rcode != 0 || *ancount < 1) return -1;
    return 0;
}

static int dns_tcp(const char *host, int port, const char *domain, int tms) {
    long long deadline = now_ms() + tms;
    unsigned char q[512], frame[514], hdr[2], ans[4096];
    int qlen = build_query(domain, q, sizeof q);
    if (qlen < 0) { printf("FAIL bad-domain\n"); return 1; }
    int fd = tcp_connect(host, port, deadline);
    if (fd < 0) { printf("FAIL connect %s:%d\n", host, port); return 1; }
    frame[0] = (unsigned char)(qlen >> 8);
    frame[1] = (unsigned char)(qlen & 0xff);
    memcpy(frame + 2, q, (size_t)qlen);
    int rc = 1, an = 0, rcode = -1, alen = 0;
    if (send_all(fd, frame, (size_t)qlen + 2, deadline) != 0) {
        printf("FAIL send\n");
    } else if (recv_exact(fd, hdr, 2, deadline) != 0) {
        printf("FAIL no-answer timeout\n");
    } else {
        alen = (hdr[0] << 8) | hdr[1];
        if (alen < 12 || alen > (int)sizeof ans) {
            printf("FAIL bad-length %d\n", alen);
        } else if (recv_exact(fd, ans, (size_t)alen, deadline) != 0) {
            printf("FAIL short-answer %d\n", alen);
        } else if (check_answer(ans, alen, &an, &rcode) != 0) {
            printf("FAIL rcode=%d ancount=%d bytes=%d\n", rcode, an, alen);
        } else {
            printf("OK bytes=%d ancount=%d\n", alen, an);
            rc = 0;
        }
    }
    close(fd);
    return rc;
}

static int dns_udp(const char *host, int port, const char *domain, int tms) {
    long long deadline = now_ms() + tms;
    unsigned char q[512], ans[4096];
    int qlen = build_query(domain, q, sizeof q);
    if (qlen < 0) { printf("FAIL bad-domain\n"); return 1; }
    struct sockaddr_in a;
    memset(&a, 0, sizeof a);
    a.sin_family = AF_INET;
    a.sin_port = htons((uint16_t)port);
    if (inet_pton(AF_INET, host, &a.sin_addr) != 1) {
        printf("FAIL bad-host\n");
        return 1;
    }
    int fd = socket(AF_INET, SOCK_DGRAM, 0);
    if (fd < 0) { printf("FAIL socket\n"); return 1; }
    if (connect(fd, (struct sockaddr *)&a, sizeof a) != 0) {
        printf("FAIL connect errno=%d\n", errno);
        close(fd);
        return 1;
    }
    int rc = 1, an = 0, rcode = -1;
    /* Two sends inside the same deadline: one lost datagram on a
     * busy LAN must not fail acceptance. */
    for (int attempt = 0; attempt < 2 && rc != 0; attempt++) {
        if (send(fd, q, (size_t)qlen, 0) < 0) {
            printf("FAIL send errno=%d\n", errno);
            break;
        }
        long long slice = now_ms() + (deadline - now_ms()) / (2 - attempt);
        if (wait_fd(fd, POLLIN, slice) != 0) continue;
        ssize_t n = recv(fd, ans, sizeof ans, 0);
        if (n < 0) continue;
        if (check_answer(ans, (int)n, &an, &rcode) != 0) {
            printf("FAIL rcode=%d ancount=%d bytes=%d\n", rcode, an, (int)n);
            break;
        }
        printf("OK bytes=%d ancount=%d\n", (int)n, an);
        rc = 0;
    }
    if (rc != 0 && an == 0 && rcode < 0) printf("FAIL no-answer timeout\n");
    close(fd);
    return rc;
}

/* SOCKS5 greeting; returns fd or -1. */
static int socks_greet(const char *host, int port, long long deadline) {
    int fd = tcp_connect(host, port, deadline);
    if (fd < 0) return -1;
    const unsigned char greet[3] = { 0x05, 0x01, 0x00 };
    unsigned char resp[2];
    if (send_all(fd, greet, 3, deadline) != 0 ||
        recv_exact(fd, resp, 2, deadline) != 0 ||
        resp[0] != 0x05 || resp[1] != 0x00) {
        close(fd);
        return -1;
    }
    return fd;
}

/* Read a SOCKS5 reply; on success fills bound addr/port, returns rep. */
static int socks_read_reply(int fd, long long deadline,
                            struct sockaddr_in *bound) {
    unsigned char h[4];
    if (recv_exact(fd, h, 4, deadline) != 0) return -1;
    if (h[0] != 0x05) return -1;
    int rep = h[1];
    unsigned char buf[256];
    size_t need;
    if (h[3] == 0x01) need = 4;
    else if (h[3] == 0x04) need = 16;
    else if (h[3] == 0x03) {
        if (recv_exact(fd, buf, 1, deadline) != 0) return -1;
        need = buf[0];
    } else return -1;
    if (recv_exact(fd, buf, need + 2, deadline) != 0) return -1;
    if (bound && h[3] == 0x01) {
        memset(bound, 0, sizeof *bound);
        bound->sin_family = AF_INET;
        memcpy(&bound->sin_addr, buf, 4);
        memcpy(&bound->sin_port, buf + 4, 2); /* network byte order */
    }
    return rep;
}

static int socks_connect(const char *shost, int sport, const char *target,
                         int tport, int tms) {
    long long deadline = now_ms() + tms;
    int fd = socks_greet(shost, sport, deadline);
    if (fd < 0) { printf("FAIL greeting\n"); return 1; }
    unsigned char req[300];
    size_t pos = 0;
    req[pos++] = 0x05; req[pos++] = 0x01; req[pos++] = 0x00;
    struct in_addr ip;
    if (inet_pton(AF_INET, target, &ip) == 1) {
        req[pos++] = 0x01;
        memcpy(req + pos, &ip, 4);
        pos += 4;
    } else {
        size_t ll = strlen(target);
        if (ll == 0 || ll > 255) { close(fd); printf("FAIL bad-target\n"); return 1; }
        req[pos++] = 0x03;
        req[pos++] = (unsigned char)ll;
        memcpy(req + pos, target, ll);
        pos += ll;
    }
    req[pos++] = (unsigned char)(tport >> 8);
    req[pos++] = (unsigned char)(tport & 0xff);
    int rc = 1;
    if (send_all(fd, req, pos, deadline) != 0) {
        printf("FAIL send\n");
    } else {
        int rep = socks_read_reply(fd, deadline, NULL);
        if (rep < 0) printf("FAIL no-reply timeout\n");
        else if (rep != 0) printf("FAIL rep=%d\n", rep);
        else { printf("OK rep=0\n"); rc = 0; }
    }
    close(fd);
    return rc;
}

static int socks_udp_dns(const char *shost, int sport, const char *dns_ip,
                         const char *domain, int tms) {
    long long deadline = now_ms() + tms;
    int fd = socks_greet(shost, sport, deadline);
    if (fd < 0) { printf("FAIL greeting\n"); return 1; }
    const unsigned char assoc[10] =
        { 0x05, 0x03, 0x00, 0x01, 0, 0, 0, 0, 0, 0 };
    struct sockaddr_in bound;
    memset(&bound, 0, sizeof bound);
    int rc = 1;
    if (send_all(fd, assoc, sizeof assoc, deadline) != 0) {
        printf("FAIL send-associate\n");
        close(fd);
        return 1;
    }
    int rep = socks_read_reply(fd, deadline, &bound);
    if (rep < 0) { printf("FAIL no-reply timeout\n"); close(fd); return 1; }
    if (rep != 0) { printf("FAIL rep=%d\n", rep); close(fd); return 1; }
    if (bound.sin_port == 0) {
        printf("FAIL rep=0 bound-port=0\n");
        close(fd);
        return 1;
    }
    /* Relay address 0.0.0.0 means "same host as the SOCKS server". */
    if (bound.sin_addr.s_addr == 0)
        inet_pton(AF_INET, shost, &bound.sin_addr);
    int ufd = socket(AF_INET, SOCK_DGRAM, 0);
    if (ufd < 0) { printf("FAIL socket\n"); close(fd); return 1; }
    if (connect(ufd, (struct sockaddr *)&bound, sizeof bound) != 0) {
        printf("FAIL udp-connect errno=%d\n", errno);
        close(ufd); close(fd);
        return 1;
    }
    unsigned char q[512], pkt[522], ans[4096];
    int qlen = build_query(domain, q, sizeof q);
    struct in_addr dip;
    if (qlen < 0 || inet_pton(AF_INET, dns_ip, &dip) != 1) {
        printf("FAIL bad-args\n");
        close(ufd); close(fd);
        return 1;
    }
    pkt[0] = 0; pkt[1] = 0; pkt[2] = 0; pkt[3] = 0x01;
    memcpy(pkt + 4, &dip, 4);
    pkt[8] = 0; pkt[9] = 53;
    memcpy(pkt + 10, q, (size_t)qlen);
    int an = 0, rcode = -1;
    for (int attempt = 0; attempt < 2 && rc != 0; attempt++) {
        if (send(ufd, pkt, (size_t)qlen + 10, 0) < 0) {
            printf("FAIL udp-send errno=%d\n", errno);
            break;
        }
        long long slice = now_ms() + (deadline - now_ms()) / (2 - attempt);
        if (wait_fd(ufd, POLLIN, slice) != 0) continue;
        ssize_t n = recv(ufd, ans, sizeof ans, 0);
        if (n < 22) continue;
        int hl = ans[3] == 0x01 ? 10 : ans[3] == 0x03 ? 4 + 1 + ans[4] + 2 : -1;
        if (hl < 0 || n <= hl) continue;
        if (check_answer(ans + hl, (int)n - hl, &an, &rcode) != 0) {
            printf("FAIL rcode=%d ancount=%d bytes=%d\n", rcode, an,
                   (int)n - hl);
            break;
        }
        printf("OK bytes=%d ancount=%d bound_port=%d\n", (int)n - hl, an,
               ntohs(bound.sin_port));
        rc = 0;
    }
    if (rc != 0 && an == 0 && rcode < 0)
        printf("FAIL rep=0 no-udp-answer timeout bound_port=%d\n",
               ntohs(bound.sin_port));
    close(ufd);
    close(fd);
    return rc;
}

int main(int argc, char **argv) {
    if (argc >= 2 && strcmp(argv[1], "dns-tcp") == 0 && argc == 6)
        return dns_tcp(argv[2], atoi(argv[3]), argv[4], atoi(argv[5]));
    if (argc >= 2 && strcmp(argv[1], "dns-udp") == 0 && argc == 6)
        return dns_udp(argv[2], atoi(argv[3]), argv[4], atoi(argv[5]));
    if (argc >= 2 && strcmp(argv[1], "socks-connect") == 0 && argc == 7)
        return socks_connect(argv[2], atoi(argv[3]), argv[4], atoi(argv[5]),
                             atoi(argv[6]));
    if (argc >= 2 && strcmp(argv[1], "socks-udp-dns") == 0 && argc == 7)
        return socks_udp_dns(argv[2], atoi(argv[3]), argv[4], argv[5],
                             atoi(argv[6]));
    fprintf(stderr,
            "usage: narcic-probe dns-tcp|dns-udp HOST PORT DOMAIN TIMEOUT_MS\n"
            "       narcic-probe socks-connect SHOST SPORT TARGET TPORT TIMEOUT_MS\n"
            "       narcic-probe socks-udp-dns SHOST SPORT DNS_IP DOMAIN TIMEOUT_MS\n");
    return 2;
}
