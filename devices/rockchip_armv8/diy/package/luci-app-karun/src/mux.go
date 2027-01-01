package main

import (
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

// Karun mux: many TCP streams + UDP datagram channels over one connection.
// Frame: type(1) id(4) len(2) payload.
// Types: 1=openTCP(addr) 2=openUDP 3=data 4=datagram(addr+data) 5=close
//        6=ping 7=pong 8=openOK 9=openErr(msg)
const (
	frOpenTCP  = 1
	frOpenUDP  = 2
	frData     = 3
	frDatagram = 4
	frClose    = 5
	frPing     = 6
	frPong     = 7
	frOpenOK   = 8
	frOpenErr  = 9
)

type muxStream struct {
	id     uint32
	sess   *muxSession
	udp    bool
	rbuf   chan []byte
	dgrams chan dgram
	closed atomic.Bool
	once   sync.Once
}
type dgram struct {
	addr string
	data []byte
}

func (s *muxStream) closeLocal() {
	s.once.Do(func() {
		s.closed.Store(true)
		close(s.rbuf)
		close(s.dgrams)
	})
}

type muxSession struct {
	c       net.Conn
	wmu     sync.Mutex
	mu      sync.Mutex
	streams map[uint32]*muxStream
	nextID  atomic.Uint32
	isSrv   bool
	dead    atomic.Bool
	pending map[uint32]chan error
}

func newMuxSession(c net.Conn, isSrv bool) *muxSession {
	s := &muxSession{c: c, streams: map[uint32]*muxStream{}, isSrv: isSrv,
		pending: map[uint32]chan error{}}
	s.nextID.Store(1)
	go s.readLoop()
	go s.keepalive()
	return s
}

func (s *muxSession) closed() bool { return s.dead.Load() }

func (s *muxSession) writeFrame(t byte, id uint32, payload []byte) error {
	if len(payload) > 65535 {
		return fmt.Errorf("frame too large %d", len(payload))
	}
	hdr := make([]byte, 7)
	hdr[0] = t
	binary.BigEndian.PutUint32(hdr[1:5], id)
	binary.BigEndian.PutUint16(hdr[5:7], uint16(len(payload)))
	s.wmu.Lock()
	defer s.wmu.Unlock()
	if _, err := s.c.Write(hdr); err != nil {
		return err
	}
	if len(payload) > 0 {
		_, err := s.c.Write(payload)
		return err
	}
	return nil
}

func (s *muxSession) keepalive() {
	t := time.NewTicker(25 * time.Second)
	defer t.Stop()
	for range t.C {
		if s.dead.Load() {
			return
		}
		if err := s.writeFrame(frPing, 0, nil); err != nil {
			s.c.Close()
			return
		}
	}
}

func (s *muxSession) readLoop() {
	defer func() {
		s.dead.Store(true)
		s.mu.Lock()
		for _, st := range s.streams {
			st.closeLocal()
		}
		for _, ch := range s.pending {
			ch <- errors.New("mux connection closed")
		}
		s.mu.Unlock()
	}()
	hdr := make([]byte, 7)
	for {
		if _, err := io.ReadFull(s.c, hdr); err != nil {
			return
		}
		t := hdr[0]
		id := binary.BigEndian.Uint32(hdr[1:5])
		n := int(binary.BigEndian.Uint16(hdr[5:7]))
		payload := make([]byte, n)
		if n > 0 {
			if _, err := io.ReadFull(s.c, payload); err != nil {
				return
			}
		}
		switch t {
		case frPing:
			s.writeFrame(frPong, 0, nil)
		case frPong:
		case frOpenOK, frOpenErr:
			s.mu.Lock()
			ch := s.pending[id]
			delete(s.pending, id)
			s.mu.Unlock()
			if ch != nil {
				if t == frOpenOK {
					ch <- nil
				} else {
					ch <- errors.New(string(payload))
				}
			}
		case frOpenTCP, frOpenUDP:
			if s.isSrv {
				go s.serveOpen(t, id, string(payload))
			}
		case frData:
			if st := s.get(id); st != nil {
				select {
				case st.rbuf <- payload:
				default:
					// Never silent: count + log, then block briefly.
					drop("buffer", "mux stream %d rx buffer full, applying backpressure", id)
					select {
					case st.rbuf <- payload:
					case <-time.After(10 * time.Second):
						drop("buffer", "mux stream %d data discarded after 10s backpressure", id)
					}
				}
			}
		case frDatagram:
			if st := s.get(id); st != nil {
				if len(payload) < 1 {
					drop("proto", "empty datagram frame")
					continue
				}
				al := int(payload[0])
				if len(payload) < 1+al {
					drop("proto", "bad datagram frame")
					continue
				}
				dg := dgram{addr: string(payload[1 : 1+al]), data: payload[1+al:]}
				select {
				case st.dgrams <- dg:
				default:
					drop("buffer", "mux udp %d queue full (%d), datagram from %s counted", id, cap(st.dgrams), dg.addr)
				}
			}
		case frClose:
			if st := s.get(id); st != nil {
				st.closeLocal()
				s.mu.Lock()
				delete(s.streams, id)
				s.mu.Unlock()
			}
		}
	}
}

func (s *muxSession) get(id uint32) *muxStream {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.streams[id]
}

func (s *muxSession) open(kind byte, addr string) (*muxStream, error) {
	id := s.nextID.Add(2)
	st := &muxStream{id: id, sess: s, udp: kind == frOpenUDP,
		rbuf: make(chan []byte, 256), dgrams: make(chan dgram, 1024)}
	ch := make(chan error, 1)
	s.mu.Lock()
	s.streams[id] = st
	s.pending[id] = ch
	s.mu.Unlock()
	if err := s.writeFrame(kind, id, []byte(addr)); err != nil {
		return nil, err
	}
	select {
	case err := <-ch:
		if err != nil {
			s.mu.Lock()
			delete(s.streams, id)
			s.mu.Unlock()
			return nil, err
		}
	case <-time.After(15 * time.Second):
		return nil, errors.New("mux open timeout")
	}
	return st, nil
}

func (s *muxSession) openTCP(addr string) (net.Conn, error) {
	st, err := s.open(frOpenTCP, addr)
	if err != nil {
		return nil, err
	}
	return &muxConn{st: st}, nil
}
func (s *muxSession) openUDP() (net.PacketConn, error) {
	st, err := s.open(frOpenUDP, "")
	if err != nil {
		return nil, err
	}
	return &muxPacketConn{st: st}, nil
}

// server side
func (s *muxSession) serveOpen(kind byte, id uint32, addr string) {
	st := &muxStream{id: id, sess: s, udp: kind == frOpenUDP,
		rbuf: make(chan []byte, 256), dgrams: make(chan dgram, 1024)}
	s.mu.Lock()
	s.streams[id] = st
	s.mu.Unlock()
	d := directDialer{}
	if kind == frOpenTCP {
		c, err := d.DialTCP(addr)
		if err != nil {
			s.writeFrame(frOpenErr, id, []byte(err.Error()))
			return
		}
		s.writeFrame(frOpenOK, id, nil)
		go func() { // remote -> mux
			buf := make([]byte, 32768)
			for {
				n, err := c.Read(buf)
				if n > 0 {
					s.writeFrame(frData, id, buf[:n])
				}
				if err != nil {
					s.writeFrame(frClose, id, nil)
					c.Close()
					return
				}
			}
		}()
		go func() { // mux -> remote
			for b := range st.rbuf {
				if _, err := c.Write(b); err != nil {
					break
				}
			}
			c.Close()
		}()
	} else {
		pc, err := d.DialUDP()
		if err != nil {
			s.writeFrame(frOpenErr, id, []byte(err.Error()))
			return
		}
		s.writeFrame(frOpenOK, id, nil)
		go func() {
			buf := make([]byte, 65535)
			for {
				n, a, err := pc.ReadFrom(buf)
				if err != nil {
					s.writeFrame(frClose, id, nil)
					return
				}
				payload := append([]byte{byte(len(a.String()))}, a.String()...)
				payload = append(payload, buf[:n]...)
				s.writeFrame(frDatagram, id, payload)
			}
		}()
		go func() {
			for dg := range st.dgrams {
				ua, err := net.ResolveUDPAddr("udp", dg.addr)
				if err != nil {
					drop("proto", "bad udp dest %s: %v", dg.addr, err)
					continue
				}
				if _, err := pc.WriteTo(dg.data, ua); err != nil {
					drop("dial", "udp write %s: %v", dg.addr, err)
				}
			}
			pc.Close()
		}()
	}
}

// muxConn = net.Conn over a mux stream
type muxConn struct {
	st  *muxStream
	buf []byte
}

func (m *muxConn) Read(b []byte) (int, error) {
	for len(m.buf) == 0 {
		chunk, ok := <-m.st.rbuf
		if !ok {
			return 0, io.EOF
		}
		m.buf = chunk
	}
	n := copy(b, m.buf)
	m.buf = m.buf[n:]
	return n, nil
}
func (m *muxConn) Write(b []byte) (int, error) {
	total := 0
	for len(b) > 0 {
		n := len(b)
		if n > 32768 {
			n = 32768
		}
		if err := m.st.sess.writeFrame(frData, m.st.id, b[:n]); err != nil {
			return total, err
		}
		total += n
		b = b[n:]
	}
	return total, nil
}
func (m *muxConn) Close() error {
	m.st.sess.writeFrame(frClose, m.st.id, nil)
	m.st.closeLocal()
	return nil
}
func (m *muxConn) LocalAddr() net.Addr  { return &net.TCPAddr{} }
func (m *muxConn) RemoteAddr() net.Addr { return &net.TCPAddr{} }
func (m *muxConn) SetDeadline(t time.Time) error {
	return nil
}
func (m *muxConn) SetReadDeadline(t time.Time) error  { return nil }
func (m *muxConn) SetWriteDeadline(t time.Time) error { return nil }

// muxPacketConn = net.PacketConn over a mux UDP channel
type muxPacketConn struct{ st *muxStream }

func (m *muxPacketConn) WriteTo(b []byte, addr net.Addr) (int, error) {
	a := addr.String()
	payload := append([]byte{byte(len(a))}, a...)
	payload = append(payload, b...)
	if err := m.st.sess.writeFrame(frDatagram, m.st.id, payload); err != nil {
		return 0, err
	}
	return len(b), nil
}
func (m *muxPacketConn) ReadFrom(b []byte) (int, net.Addr, error) {
	dg, ok := <-m.st.dgrams
	if !ok {
		return 0, nil, io.EOF
	}
	ua, _ := net.ResolveUDPAddr("udp", dg.addr)
	return copy(b, dg.data), ua, nil
}
func (m *muxPacketConn) Close() error {
	m.st.sess.writeFrame(frClose, m.st.id, nil)
	m.st.closeLocal()
	return nil
}
func (m *muxPacketConn) LocalAddr() net.Addr              { return &net.UDPAddr{} }
func (m *muxPacketConn) SetDeadline(t time.Time) error    { return nil }
func (m *muxPacketConn) SetReadDeadline(t time.Time) error {
	return nil
}
func (m *muxPacketConn) SetWriteDeadline(t time.Time) error { return nil }
