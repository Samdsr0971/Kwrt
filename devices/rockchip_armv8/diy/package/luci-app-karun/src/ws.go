package main

import (
	"bufio"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Minimal WebSocket (RFC 6455) binary transport, stdlib only.
// Client masks, server does not. Fragmentation is reassembled, ping->pong.

type wsConn struct {
	c      net.Conn
	r      *bufio.Reader
	client bool
	wmu    sync.Mutex
	rbuf   []byte
}

func wsDial(server, host string) (net.Conn, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	c, err := d.Dial("tcp", server)
	if err != nil {
		return nil, err
	}
	if host == "" {
		host = server
	}
	keyB := make([]byte, 16)
	rand.Read(keyB)
	key := base64.StdEncoding.EncodeToString(keyB)
	fmt.Fprintf(c, "GET /karun HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n", host, key)
	br := bufio.NewReader(c)
	line, err := br.ReadString('\n')
	if err != nil {
		c.Close()
		return nil, err
	}
	if !strings.Contains(line, "101") {
		c.Close()
		return nil, fmt.Errorf("ws upgrade: %s", strings.TrimSpace(line))
	}
	for {
		l, err := br.ReadString('\n')
		if err != nil || l == "\r\n" || l == "\n" {
			break
		}
	}
	return &wsConn{c: c, r: br, client: true}, nil
}

func wsAccept(w http.ResponseWriter, r *http.Request) (net.Conn, error) {
	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" {
		return nil, errors.New("ws: no key")
	}
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	accept := base64.StdEncoding.EncodeToString(h[:])
	hj, ok := w.(http.Hijacker)
	if !ok {
		return nil, errors.New("ws: no hijacker")
	}
	c, brw, err := hj.Hijack()
	if err != nil {
		return nil, err
	}
	fmt.Fprintf(brw, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n", accept)
	brw.Flush()
	return &wsConn{c: c, r: brw.Reader, client: false}, nil
}

func (w *wsConn) writeFrame(op byte, payload []byte) error {
	w.wmu.Lock()
	defer w.wmu.Unlock()
	var hdr []byte
	hdr = append(hdr, 0x80|op)
	maskBit := byte(0)
	if w.client {
		maskBit = 0x80
	}
	n := len(payload)
	switch {
	case n < 126:
		hdr = append(hdr, maskBit|byte(n))
	case n < 65536:
		hdr = append(hdr, maskBit|126, byte(n>>8), byte(n))
	default:
		hdr = append(hdr, maskBit|127)
		var b [8]byte
		binary.BigEndian.PutUint64(b[:], uint64(n))
		hdr = append(hdr, b[:]...)
	}
	if w.client {
		mask := make([]byte, 4)
		rand.Read(mask)
		hdr = append(hdr, mask...)
		masked := make([]byte, n)
		for i := range payload {
			masked[i] = payload[i] ^ mask[i%4]
		}
		payload = masked
	}
	if _, err := w.c.Write(hdr); err != nil {
		return err
	}
	_, err := w.c.Write(payload)
	return err
}

func (w *wsConn) Write(b []byte) (int, error) {
	if err := w.writeFrame(2, b); err != nil {
		return 0, err
	}
	return len(b), nil
}

func (w *wsConn) Read(b []byte) (int, error) {
	for len(w.rbuf) == 0 {
		hdr := make([]byte, 2)
		if _, err := io.ReadFull(w.r, hdr); err != nil {
			return 0, err
		}
		op := hdr[0] & 0x0f
		masked := hdr[1]&0x80 != 0
		n := int64(hdr[1] & 0x7f)
		if n == 126 {
			x := make([]byte, 2)
			io.ReadFull(w.r, x)
			n = int64(binary.BigEndian.Uint16(x))
		} else if n == 127 {
			x := make([]byte, 8)
			io.ReadFull(w.r, x)
			n = int64(binary.BigEndian.Uint64(x))
		}
		var mask []byte
		if masked {
			mask = make([]byte, 4)
			io.ReadFull(w.r, mask)
		}
		payload := make([]byte, n)
		if _, err := io.ReadFull(w.r, payload); err != nil {
			return 0, err
		}
		if masked {
			for i := range payload {
				payload[i] ^= mask[i%4]
			}
		}
		switch op {
		case 9: // ping
			w.writeFrame(10, payload)
		case 8: // close
			return 0, io.EOF
		case 0, 1, 2:
			w.rbuf = append(w.rbuf, payload...)
		}
	}
	n := copy(b, w.rbuf)
	w.rbuf = w.rbuf[n:]
	return n, nil
}

func (w *wsConn) Close() error {
	w.writeFrame(8, nil)
	return w.c.Close()
}
func (w *wsConn) LocalAddr() net.Addr                { return w.c.LocalAddr() }
func (w *wsConn) RemoteAddr() net.Addr               { return w.c.RemoteAddr() }
func (w *wsConn) SetDeadline(t time.Time) error      { return w.c.SetDeadline(t) }
func (w *wsConn) SetReadDeadline(t time.Time) error  { return w.c.SetReadDeadline(t) }
func (w *wsConn) SetWriteDeadline(t time.Time) error { return w.c.SetWriteDeadline(t) }
