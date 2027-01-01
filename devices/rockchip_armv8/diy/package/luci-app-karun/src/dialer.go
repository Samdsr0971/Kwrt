package main

import (
	"bufio"
	"crypto/tls"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"strconv"
	"strings"
	"time"
)

// Dialer is one transport. Every transport must carry BOTH TCP and UDP,
// or say so loudly: UDP() returns an explicit error, never a silent drop.
type Dialer interface {
	Name() string
	DialTCP(addr string) (net.Conn, error)
	DialUDP() (net.PacketConn, error)
}

type directDialer struct{}

func (directDialer) Name() string { return "direct" }
func (directDialer) DialTCP(addr string) (net.Conn, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	return d.Dial("tcp", addr)
}
func (directDialer) DialUDP() (net.PacketConn, error) {
	return net.ListenPacket("udp", ":0")
}

// ---- upstream SOCKS5 (TCP CONNECT + UDP ASSOCIATE) ----

type socksDialer struct{ server, user, pass string }

func (s *socksDialer) Name() string { return "socks5://" + s.server }

func socksHandshake(c net.Conn, user, pass string) error {
	if user != "" {
		if _, err := c.Write([]byte{5, 2, 0, 2}); err != nil {
			return err
		}
	} else {
		if _, err := c.Write([]byte{5, 1, 0}); err != nil {
			return err
		}
	}
	buf := make([]byte, 2)
	if _, err := readFull(c, buf); err != nil {
		return err
	}
	if buf[0] != 5 {
		return errors.New("socks: bad version")
	}
	if buf[1] == 2 {
		if user == "" {
			return errors.New("socks: auth required")
		}
		req := []byte{1, byte(len(user))}
		req = append(req, user...)
		req = append(req, byte(len(pass)))
		req = append(req, pass...)
		if _, err := c.Write(req); err != nil {
			return err
		}
		if _, err := readFull(c, buf); err != nil {
			return err
		}
		if buf[1] != 0 {
			return errors.New("socks: auth failed")
		}
	} else if buf[1] != 0 {
		return fmt.Errorf("socks: method %d rejected", buf[1])
	}
	return nil
}

func socksAddr(addr string) ([]byte, error) {
	host, portS, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, err
	}
	port, err := strconv.Atoi(portS)
	if err != nil {
		return nil, err
	}
	var out []byte
	if ip := net.ParseIP(host); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			out = append([]byte{1}, ip4...)
		} else {
			out = append([]byte{4}, ip.To16()...)
		}
	} else {
		if len(host) > 255 {
			return nil, errors.New("socks: host too long")
		}
		out = append([]byte{3, byte(len(host))}, host...)
	}
	return append(out, byte(port>>8), byte(port)), nil
}

func readSocksReply(c net.Conn) (string, error) {
	head := make([]byte, 4)
	if _, err := readFull(c, head); err != nil {
		return "", err
	}
	if head[0] != 5 || head[1] != 0 {
		return "", fmt.Errorf("socks: reply code %d", head[1])
	}
	var host string
	switch head[3] {
	case 1:
		b := make([]byte, 4)
		if _, err := readFull(c, b); err != nil {
			return "", err
		}
		host = net.IP(b).String()
	case 4:
		b := make([]byte, 16)
		if _, err := readFull(c, b); err != nil {
			return "", err
		}
		host = net.IP(b).String()
	case 3:
		l := make([]byte, 1)
		if _, err := readFull(c, l); err != nil {
			return "", err
		}
		b := make([]byte, int(l[0]))
		if _, err := readFull(c, b); err != nil {
			return "", err
		}
		host = string(b)
	default:
		return "", fmt.Errorf("socks: atyp %d", head[3])
	}
	p := make([]byte, 2)
	if _, err := readFull(c, p); err != nil {
		return "", err
	}
	return net.JoinHostPort(host, strconv.Itoa(int(p[0])<<8|int(p[1]))), nil
}

func (s *socksDialer) connect(cmd byte, addr string) (net.Conn, string, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	c, err := d.Dial("tcp", s.server)
	if err != nil {
		return nil, "", err
	}
	c.SetDeadline(time.Now().Add(15 * time.Second))
	if err := socksHandshake(c, s.user, s.pass); err != nil {
		c.Close()
		return nil, "", err
	}
	ab, err := socksAddr(addr)
	if err != nil {
		c.Close()
		return nil, "", err
	}
	if _, err := c.Write(append([]byte{5, cmd, 0}, ab...)); err != nil {
		c.Close()
		return nil, "", err
	}
	bound, err := readSocksReply(c)
	if err != nil {
		c.Close()
		return nil, "", err
	}
	c.SetDeadline(time.Time{})
	return c, bound, nil
}

func (s *socksDialer) DialTCP(addr string) (net.Conn, error) {
	c, _, err := s.connect(1, addr)
	return c, err
}

type socksUDPConn struct {
	udp   *net.UDPConn
	ctrl  net.Conn
	relay *net.UDPAddr
}

func (s *socksDialer) DialUDP() (net.PacketConn, error) {
	ctrl, bound, err := s.connect(3, "0.0.0.0:0")
	if err != nil {
		return nil, err
	}
	relay, err := net.ResolveUDPAddr("udp", bound)
	if err != nil {
		ctrl.Close()
		return nil, err
	}
	// Some servers reply 0.0.0.0:port; use the server's IP then.
	if relay.IP.IsUnspecified() {
		if sh, _, e := net.SplitHostPort(s.server); e == nil {
			relay.IP = net.ParseIP(sh)
		}
	}
	udp, err := net.ListenUDP("udp", nil)
	if err != nil {
		ctrl.Close()
		return nil, err
	}
	udp.SetReadBuffer(1 << 20)
	udp.SetWriteBuffer(1 << 20)
	return &socksUDPConn{udp: udp, ctrl: ctrl, relay: relay}, nil
}

func (c *socksUDPConn) WriteTo(b []byte, addr net.Addr) (int, error) {
	ab, err := socksAddr(addr.String())
	if err != nil {
		return 0, err
	}
	pkt := append([]byte{0, 0, 0}, ab...)
	pkt = append(pkt, b...)
	if _, err := c.udp.WriteToUDP(pkt, c.relay); err != nil {
		return 0, err
	}
	return len(b), nil
}

func (c *socksUDPConn) ReadFrom(b []byte) (int, net.Addr, error) {
	buf := make([]byte, 65535)
	n, _, err := c.udp.ReadFromUDP(buf)
	if err != nil {
		return 0, nil, err
	}
	if n < 4 {
		drop("proto", "short socks udp packet %d bytes", n)
		return 0, nil, errors.New("short socks udp")
	}
	if buf[2] != 0 {
		drop("proto", "fragmented socks udp not supported, frag=%d", buf[2])
		return 0, nil, errors.New("socks udp fragment")
	}
	// parse address starting at buf[3]
	rest := buf[3:n]
	var host string
	var off int
	switch rest[0] {
	case 1:
		host = net.IP(rest[1:5]).String()
		off = 5
	case 4:
		host = net.IP(rest[1:17]).String()
		off = 17
	case 3:
		l := int(rest[1])
		host = string(rest[2 : 2+l])
		off = 2 + l
	default:
		return 0, nil, fmt.Errorf("socks udp atyp %d", rest[0])
	}
	port := int(rest[off])<<8 | int(rest[off+1])
	payload := rest[off+2:]
	return copy(b, payload), &net.UDPAddr{IP: net.ParseIP(host), Port: port}, nil
}

func (c *socksUDPConn) Close() error {
	c.ctrl.Close()
	return c.udp.Close()
}
func (c *socksUDPConn) LocalAddr() net.Addr               { return c.udp.LocalAddr() }
func (c *socksUDPConn) SetDeadline(t time.Time) error     { return c.udp.SetDeadline(t) }
func (c *socksUDPConn) SetReadDeadline(t time.Time) error { return c.udp.SetReadDeadline(t) }
func (c *socksUDPConn) SetWriteDeadline(t time.Time) error {
	return c.udp.SetWriteDeadline(t)
}

// ---- upstream HTTP CONNECT (TCP only; UDP is an explicit error) ----

type httpDialer struct{ server, user, pass string }

func (h *httpDialer) Name() string { return "http://" + h.server }
func (h *httpDialer) DialTCP(addr string) (net.Conn, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	c, err := d.Dial("tcp", h.server)
	if err != nil {
		return nil, err
	}
	c.SetDeadline(time.Now().Add(15 * time.Second))
	var sb strings.Builder
	fmt.Fprintf(&sb, "CONNECT %s HTTP/1.1\r\nHost: %s\r\n", addr, addr)
	if h.user != "" {
		fmt.Fprintf(&sb, "Proxy-Authorization: Basic %s\r\n",
			base64.StdEncoding.EncodeToString([]byte(h.user+":"+h.pass)))
	}
	sb.WriteString("\r\n")
	if _, err := c.Write([]byte(sb.String())); err != nil {
		c.Close()
		return nil, err
	}
	br := bufio.NewReader(c)
	line, err := br.ReadString('\n')
	if err != nil {
		c.Close()
		return nil, err
	}
	if !strings.Contains(line, " 200") {
		c.Close()
		return nil, fmt.Errorf("http connect: %s", strings.TrimSpace(line))
	}
	for {
		l, err := br.ReadString('\n')
		if err != nil || l == "\r\n" || l == "\n" {
			break
		}
	}
	c.SetDeadline(time.Time{})
	if br.Buffered() > 0 {
		return &bufferedConn{Conn: c, r: br}, nil
	}
	return c, nil
}
func (h *httpDialer) DialUDP() (net.PacketConn, error) {
	return nil, errors.New("http CONNECT transport cannot carry UDP (explicit, not dropped)")
}

type bufferedConn struct {
	net.Conn
	r *bufio.Reader
}

func (b *bufferedConn) Read(p []byte) (int, error) { return b.r.Read(p) }

// ---- TLS / WebSocket mux transports (Karun server mode on the far end) ----

type muxDialer struct {
	kind   string // tls | ws
	server string
	sni    string
	insecure bool
	sess   *muxSession
}

func (m *muxDialer) Name() string { return m.kind + "://" + m.server }

func (m *muxDialer) session() (*muxSession, error) {
	if m.sess != nil && !m.sess.closed() {
		return m.sess, nil
	}
	var c net.Conn
	var err error
	d := net.Dialer{Timeout: 10 * time.Second}
	switch m.kind {
	case "tls":
		sni := m.sni
		if sni == "" {
			sni, _, _ = net.SplitHostPort(m.server)
		}
		c, err = tls.DialWithDialer(&d, "tcp", m.server, &tls.Config{
			ServerName: sni, InsecureSkipVerify: m.insecure, MinVersion: tls.VersionTLS12,
		})
	case "ws":
		c, err = wsDial(m.server, m.sni)
	default:
		return nil, fmt.Errorf("unknown mux kind %s", m.kind)
	}
	if err != nil {
		return nil, err
	}
	m.sess = newMuxSession(c, false)
	return m.sess, nil
}

func (m *muxDialer) DialTCP(addr string) (net.Conn, error) {
	s, err := m.session()
	if err != nil {
		return nil, err
	}
	return s.openTCP(addr)
}
func (m *muxDialer) DialUDP() (net.PacketConn, error) {
	s, err := m.session()
	if err != nil {
		return nil, err
	}
	return s.openUDP()
}

func readFull(c net.Conn, b []byte) (int, error) {
	n := 0
	for n < len(b) {
		m, err := c.Read(b[n:])
		n += m
		if err != nil {
			return n, err
		}
	}
	return n, nil
}
