package main

import (
	"encoding/binary"
	"fmt"
	"io"
	"log"
	"net"
	"strconv"
	"time"
)

// SOCKS5 server with real UDP ASSOCIATE. Unlike Aether, UDP is carried,
// not discarded; every failure is counted and logged.
type socksServer struct {
	dialer Dialer
}

func (s *socksServer) serve(ln net.Listener) error {
	for {
		c, err := ln.Accept()
		if err != nil {
			return err
		}
		go s.handle(c)
	}
}

func (s *socksServer) handle(c net.Conn) {
	defer c.Close()
	c.SetDeadline(time.Now().Add(20 * time.Second))
	head := make([]byte, 2)
	if _, err := io.ReadFull(c, head); err != nil || head[0] != 5 {
		drop("proto", "socks greeting bad")
		return
	}
	methods := make([]byte, int(head[1]))
	io.ReadFull(c, methods)
	c.Write([]byte{5, 0}) // no auth (LAN only; bind address controls exposure)
	req := make([]byte, 4)
	if _, err := io.ReadFull(c, req); err != nil {
		return
	}
	cmd, atyp := req[1], req[3]
	var host string
	switch atyp {
	case 1:
		b := make([]byte, 4)
		io.ReadFull(c, b)
		host = net.IP(b).String()
	case 4:
		b := make([]byte, 16)
		io.ReadFull(c, b)
		host = net.IP(b).String()
	case 3:
		l := make([]byte, 1)
		io.ReadFull(c, l)
		b := make([]byte, int(l[0]))
		io.ReadFull(c, b)
		host = string(b)
	default:
		c.Write([]byte{5, 8, 0, 1, 0, 0, 0, 0, 0, 0})
		drop("proto", "socks atyp %d", atyp)
		return
	}
	pb := make([]byte, 2)
	io.ReadFull(c, pb)
	port := int(binary.BigEndian.Uint16(pb))
	addr := net.JoinHostPort(host, strconv.Itoa(port))
	c.SetDeadline(time.Time{})

	switch cmd {
	case 1: // CONNECT
		remote, err := s.dialer.DialTCP(addr)
		if err != nil {
			drop("dial", "tcp %s via %s: %v", addr, s.dialer.Name(), err)
			c.Write([]byte{5, 5, 0, 1, 0, 0, 0, 0, 0, 0})
			return
		}
		defer remote.Close()
		stats.TCPConns.Add(1)
		c.Write([]byte{5, 0, 0, 1, 0, 0, 0, 0, 0, 0})
		relay(c, remote)
	case 3: // UDP ASSOCIATE
		s.udpAssociate(c)
	default:
		c.Write([]byte{5, 7, 0, 1, 0, 0, 0, 0, 0, 0})
		drop("proto", "socks cmd %d unsupported (explicit)", cmd)
	}
}

func relay(a, b net.Conn) {
	done := make(chan struct{}, 2)
	go func() {
		n, _ := io.CopyBuffer(b, a, make([]byte, 32768))
		stats.BytesUp.Add(n)
		done <- struct{}{}
	}()
	go func() {
		n, _ := io.CopyBuffer(a, b, make([]byte, 32768))
		stats.BytesDown.Add(n)
		done <- struct{}{}
	}()
	<-done
	a.Close()
	b.Close()
	<-done
}

func (s *socksServer) udpAssociate(ctrl net.Conn) {
	local, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4zero, Port: 0})
	if err != nil {
		drop("dial", "udp associate listen: %v", err)
		ctrl.Write([]byte{5, 1, 0, 1, 0, 0, 0, 0, 0, 0})
		return
	}
	defer local.Close()
	local.SetReadBuffer(1 << 20)
	local.SetWriteBuffer(1 << 20)
	upstream, err := s.dialer.DialUDP()
	if err != nil {
		drop("dial", "udp via %s: %v", s.dialer.Name(), err)
		ctrl.Write([]byte{5, 1, 0, 1, 0, 0, 0, 0, 0, 0})
		return
	}
	defer upstream.Close()
	stats.UDPSessions.Add(1)

	// Tell client where to send UDP. Use ctrl local IP so LAN clients reach us.
	la := ctrl.LocalAddr().(*net.TCPAddr)
	reply := []byte{5, 0, 0, 1}
	reply = append(reply, la.IP.To4()...)
	p := local.LocalAddr().(*net.UDPAddr).Port
	reply = append(reply, byte(p>>8), byte(p))
	ctrl.Write(reply)
	log.Printf("udp associate via %s on %s", s.dialer.Name(), local.LocalAddr())

	var clientAddr *net.UDPAddr
	done := make(chan struct{})
	go func() { // upstream -> client
		buf := make([]byte, 65535)
		for {
			n, from, err := upstream.ReadFrom(buf)
			if err != nil {
				close(done)
				return
			}
			if clientAddr == nil {
				drop("other", "udp reply from %s before client known", from)
				continue
			}
			ab, err := socksAddr(from.String())
			if err != nil {
				drop("proto", "udp reply addr %s: %v", from, err)
				continue
			}
			pkt := append([]byte{0, 0, 0}, ab...)
			pkt = append(pkt, buf[:n]...)
			if _, err := local.WriteToUDP(pkt, clientAddr); err != nil {
				drop("other", "udp to client: %v", err)
			}
			stats.BytesDown.Add(int64(n))
		}
	}()
	go func() { // client -> upstream
		buf := make([]byte, 65535)
		for {
			n, from, err := local.ReadFromUDP(buf)
			if err != nil {
				return
			}
			clientAddr = from
			if n < 4 || buf[2] != 0 {
				drop("proto", "bad/fragmented socks udp from %s (frag=%d)", from, buf[2])
				continue
			}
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
				drop("proto", "udp atyp %d", rest[0])
				continue
			}
			port := int(rest[off])<<8 | int(rest[off+1])
			// Resolve domain destinations here (DNS through system resolver).
			ip := net.ParseIP(host)
			if ip == nil {
				ips, err := net.LookupIP(host)
				if err != nil || len(ips) == 0 {
					drop("dial", "dns %s: %v", host, err)
					continue
				}
				ip = ips[0]
			}
			dst := &net.UDPAddr{IP: ip, Port: port}
			payload := rest[off+2:]
			if _, err := upstream.WriteTo(payload, dst); err != nil {
				drop("dial", "udp to %s via %s: %v", dst, s.dialer.Name(), err)
				continue
			}
			stats.BytesUp.Add(int64(len(payload)))
		}
	}()
	// Association lives as long as the TCP control connection.
	io.Copy(io.Discard, ctrl)
	fmt.Println("udp associate closed")
}
