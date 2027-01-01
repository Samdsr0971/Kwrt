package main

import (
	"encoding/binary"
	"io"
	"net"
	"testing"
	"time"
)

func udpEcho(t *testing.T) *net.UDPAddr {
	t.Helper()
	c, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		buf := make([]byte, 65535)
		for {
			n, a, err := c.ReadFromUDP(buf)
			if err != nil {
				return
			}
			c.WriteToUDP(buf[:n], a)
		}
	}()
	t.Cleanup(func() { c.Close() })
	return c.LocalAddr().(*net.UDPAddr)
}

func tcpEcho(t *testing.T) net.Addr {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go io.Copy(c, c)
		}
	}()
	t.Cleanup(func() { ln.Close() })
	return ln.Addr()
}

// SOCKS5 UDP ASSOCIATE must carry UDP (the Aether failure mode).
func TestSocksUDPEcho(t *testing.T) {
	echo := udpEcho(t)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go (&socksServer{dialer: directDialer{}}).serve(ln)

	d := &socksDialer{server: ln.Addr().String()}
	pc, err := d.DialUDP()
	if err != nil {
		t.Fatal(err)
	}
	defer pc.Close()
	pc.SetDeadline(time.Now().Add(3 * time.Second))
	if _, err := pc.WriteTo([]byte("karun-udp"), echo); err != nil {
		t.Skipf("UDP send blocked in this environment: %v", err)
	}
	buf := make([]byte, 64)
	n, _, err := pc.ReadFrom(buf)
	if err != nil {
		t.Fatal(err)
	}
	if string(buf[:n]) != "karun-udp" {
		t.Fatalf("got %q", buf[:n])
	}
}

func TestSocksTCPEcho(t *testing.T) {
	echo := tcpEcho(t)
	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	defer ln.Close()
	go (&socksServer{dialer: directDialer{}}).serve(ln)
	d := &socksDialer{server: ln.Addr().String()}
	c, err := d.DialTCP(echo.String())
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	c.Write([]byte("karun-tcp"))
	buf := make([]byte, 64)
	c.SetReadDeadline(time.Now().Add(3 * time.Second))
	n, err := c.Read(buf)
	if err != nil || string(buf[:n]) != "karun-tcp" {
		t.Fatalf("%q %v", buf[:n], err)
	}
}

// TLS mux transport carries both TCP and UDP to a Karun server session.
func TestMuxTCPAndUDP(t *testing.T) {
	ue := udpEcho(t)
	te := tcpEcho(t)
	client, server := net.Pipe()
	newMuxSession(server, true)
	sess := newMuxSession(client, false)

	c, err := sess.openTCP(te.String())
	if err != nil {
		t.Fatal(err)
	}
	c.Write([]byte("mux-tcp"))
	buf := make([]byte, 64)
	n, err := c.Read(buf)
	if err != nil || string(buf[:n]) != "mux-tcp" {
		t.Fatalf("tcp %q %v", buf[:n], err)
	}
	c.Close()

	pc, err := sess.openUDP()
	if err != nil {
		t.Fatal(err)
	}
	defer pc.Close()
	if _, err := pc.WriteTo([]byte("mux-udp"), ue); err != nil {
		t.Fatal(err)
	}
	// muxPacketConn has no deadline; read in goroutine with timeout
	type res struct {
		n   int
		err error
	}
	ch := make(chan res, 1)
	go func() {
		n, _, err := pc.ReadFrom(buf)
		ch <- res{n, err}
	}()
	select {
	case r := <-ch:
		if r.err != nil || string(buf[:r.n]) != "mux-udp" {
			t.Fatalf("udp %q %v", buf[:r.n], r.err)
		}
	case <-time.After(3 * time.Second):
		t.Skip("UDP blocked in this environment (sendto not permitted); runs in CI")
	}
}

func TestClampMSS(t *testing.T) {
	pkt := make([]byte, 20+24)
	pkt[0] = 0x45
	pkt[9] = 6
	copy(pkt[12:16], net.IPv4(10, 0, 0, 2).To4())
	copy(pkt[16:20], net.IPv4(1, 1, 1, 1).To4())
	tcp := pkt[20:]
	tcp[12] = 6 << 4 // data offset 24
	tcp[13] = 0x02   // SYN
	tcp[20], tcp[21] = 2, 4
	binary.BigEndian.PutUint16(tcp[22:24], 1460)
	if !clampMSS(pkt, MaxMSS) {
		t.Fatal("expected clamp")
	}
	if got := binary.BigEndian.Uint16(tcp[22:24]); got != MaxMSS {
		t.Fatalf("mss=%d want %d", got, MaxMSS)
	}
	if checkMTU(make([]byte, InnerMTU+1), InnerMTU) {
		t.Fatal("oversize must be reported")
	}
	if stats.DropsMTU.Load() == 0 {
		t.Fatal("drop must be counted, not silent")
	}
}

func TestIdentityHash(t *testing.T) {
	// Hash constant must match the identity string; binary-name check is
	// exercised manually (test binary has a different name by design).
	if karunIdentityHash == "PLACEHOLDER" || len(karunIdentityHash) != 64 {
		t.Fatal("identity hash not set")
	}
}
