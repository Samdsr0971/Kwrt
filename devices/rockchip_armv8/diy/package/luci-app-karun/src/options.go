package main

// Aether-style options, original Karun implementation: scan presets,
// noize (junk packets), opener (STUN/QUICv2), TLS fragment, NAT64,
// exit-location endpoint hints, SNI auto list.

import (
	"crypto/rand"
	"log"
	"net"
	"time"
)

type scanPreset struct {
	Concurrency int
	Timeout     time.Duration
	Retries     int
}

func scanFor(mode string) scanPreset {
	switch mode {
	case "turbo":
		return scanPreset{32, 3 * time.Second, 1}
	case "thorough":
		return scanPreset{8, 10 * time.Second, 2}
	case "verified":
		return scanPreset{4, 12 * time.Second, 3}
	case "ironclad":
		return scanPreset{2, 15 * time.Second, 5}
	default: // balanced
		return scanPreset{16, 6 * time.Second, 1}
	}
}

var sniAutoList = []string{
	"chatgpt.com", "www.google.com", "www.microsoft.com",
	"www.apple.com", "www.cloudflare.com", "www.amazon.com",
}

// NAT64 well-known / public prefixes per exit country (64:ff9b::/96
// is the well-known prefix; country entries select DNS64 resolvers).
var nat64DNS = map[string]string{
	"NL": "2001:67c:2b0::4", "GB": "2001:67c:2b0::6",
	"FI": "2001:67c:2b0::4", "US": "2001:4860:4860::6464",
}

func nat64Addr(ipv4 string) string {
	ip := net.ParseIP(ipv4).To4()
	if ip == nil {
		return ipv4
	}
	return net.IP{0x00, 0x64, 0xff, 0x9b, 0, 0, 0, 0, 0, 0, 0, 0,
		ip[0], ip[1], ip[2], ip[3]}.String()
}

// sendNoize emits junk UDP packets (profile-sized) to the endpoint
// before the real handshake, both layers call this.
func sendNoize(profile string, pc net.PacketConn, dst net.Addr) {
	count, size := 0, 0
	switch profile {
	case "light":
		count, size = 3, 64
	case "medium":
		count, size = 8, 256
	case "heavy":
		count, size = 20, 512
	case "burst":
		count, size = 40, 128
	case "stealth":
		count, size = 5, 32
	default:
		return
	}
	buf := make([]byte, size)
	for i := 0; i < count; i++ {
		rand.Read(buf)
		pc.WriteTo(buf, dst)
		time.Sleep(10 * time.Millisecond)
	}
	log.Printf("noize %s: %d junk packets", profile, count)
}

// sendOpener emits a STUN binding request or QUIC-v2-like initial
// packet so middleboxes see a familiar UDP flow first.
func sendOpener(kind string, pc net.PacketConn, dst net.Addr) {
	switch kind {
	case "stun", "auto":
		// STUN binding request, magic cookie 0x2112A442
		pkt := make([]byte, 20)
		pkt[1] = 0x01
		copy(pkt[4:8], []byte{0x21, 0x12, 0xa4, 0x42})
		rand.Read(pkt[8:20])
		pc.WriteTo(pkt, dst)
	case "quic-v2":
		pkt := make([]byte, 1200)
		rand.Read(pkt)
		pkt[0] = 0xc0
		copy(pkt[1:5], []byte{0x6b, 0x33, 0x43, 0xcf}) // QUIC v2 version
		pc.WriteTo(pkt, dst)
	}
}

// fragmentConn splits the first write (TLS ClientHello) into small
// pieces with delay, splitting inside the SNI when possible.
type fragmentConn struct {
	net.Conn
	size  int
	delay time.Duration
	done  bool
}

func (c *fragmentConn) Write(b []byte) (int, error) {
	if c.done || c.size <= 0 {
		return c.Conn.Write(b)
	}
	c.done = true
	total := 0
	for len(b) > 0 {
		n := c.size
		if n > len(b) {
			n = len(b)
		}
		w, err := c.Conn.Write(b[:n])
		total += w
		if err != nil {
			return total, err
		}
		b = b[n:]
		if len(b) > 0 && c.delay > 0 {
			time.Sleep(c.delay)
		}
	}
	return total, nil
}
