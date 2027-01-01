package main

// Cloudflare WARP transport (original code, Aether pattern only).
// Registers a free WARP account at api.cloudflareclient.com, then runs
// WireGuard (wireguard-go + netstack, MTU 1200) to a scanned endpoint.
// MASQUE/QUIC is NOT implemented: if UDP to WARP is filtered, this
// transport fails its probe loudly and the next transport is chosen.

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"sync"
	"time"

	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

type warpState struct {
	PrivateKey string `json:"private_key"` // base64
	PeerKey    string `json:"peer_key"`
	Endpoint   string `json:"endpoint"`
	AddrV4     string `json:"addr_v4"`
	AddrV6     string `json:"addr_v6"`
	Reserved   []byte `json:"reserved,omitempty"`
}

var warpEndpoints = []string{
	"188.114.96.1:2408", "188.114.97.1:2408",
	"engage.cloudflareclient.com:2408",
	"162.159.192.1:2408", "162.159.193.1:2408",
	"162.159.192.1:500", "162.159.193.1:1701",
	"162.159.192.1:4500", "162.159.193.1:4443",
	"162.159.192.1:8443", "162.159.193.1:8095",
	"188.114.96.1:500", "188.114.97.1:4500",
}

func warpRegister(statePath string) (*warpState, error) {
	if b, err := os.ReadFile(statePath); err == nil {
		var st warpState
		if json.Unmarshal(b, &st) == nil && st.PrivateKey != "" {
			return &st, nil
		}
	}
	priv := make([]byte, 32)
	if _, err := rand.Read(priv); err != nil {
		return nil, err
	}
	priv[0] &= 248
	priv[31] &= 127
	priv[31] |= 64
	key, err := ecdh.X25519().NewPrivateKey(priv)
	if err != nil {
		return nil, err
	}
	pub := base64.StdEncoding.EncodeToString(key.PublicKey().Bytes())
	id := make([]byte, 11)
	rand.Read(id)
	body, _ := json.Marshal(map[string]any{
		"key": pub, "install_id": hex.EncodeToString(id),
		"fcm_token": hex.EncodeToString(id) + ":APA91b",
		"tos": time.Now().UTC().Format("2006-01-02T15:04:05.000Z07:00"),
		"type": "Android", "model": "Karun", "locale": "en_US",
	})
	req, _ := http.NewRequest("POST", "https://api.cloudflareclient.com/v0a2158/reg", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "okhttp/3.12.1")
	resp, err := (&http.Client{Timeout: 20 * time.Second}).Do(req)
	if err != nil {
		return nil, fmt.Errorf("warp register: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode/100 != 2 {
		return nil, fmt.Errorf("warp register http %d: %s", resp.StatusCode, string(raw[:min(len(raw), 200)]))
	}
	var r struct {
		Config struct {
			ClientID  string `json:"client_id"`
			Interface struct {
				Addresses struct {
					V4 string `json:"v4"`
					V6 string `json:"v6"`
				} `json:"addresses"`
			} `json:"interface"`
			Peers []struct {
				PublicKey string `json:"public_key"`
				Endpoint  struct {
					Host string `json:"host"`
				} `json:"endpoint"`
			} `json:"peers"`
		} `json:"config"`
	}
	if err := json.Unmarshal(raw, &r); err != nil || len(r.Config.Peers) == 0 {
		return nil, fmt.Errorf("warp register: bad response %v", err)
	}
	st := &warpState{
		PrivateKey: base64.StdEncoding.EncodeToString(priv),
		PeerKey:    r.Config.Peers[0].PublicKey,
		Endpoint:   r.Config.Peers[0].Endpoint.Host,
		AddrV4:     r.Config.Interface.Addresses.V4,
		AddrV6:     r.Config.Interface.Addresses.V6,
	}
	if cid, err := base64.StdEncoding.DecodeString(r.Config.ClientID); err == nil {
		st.Reserved = cid
	}
	if b, err := json.Marshal(st); err == nil {
		os.WriteFile(statePath, b, 0600)
	}
	log.Printf("warp: registered free account, endpoint %s", st.Endpoint)
	return st, nil
}

// reservedBind stamps the WARP client_id into the 3 reserved bytes of
// every WireGuard packet header; Cloudflare drops handshakes without it.
type reservedBind struct {
	conn.Bind
	reserved []byte
}

func (b *reservedBind) Send(bufs [][]byte, ep conn.Endpoint) error {
	if len(b.reserved) >= 3 {
		for _, p := range bufs {
			if len(p) > 4 && p[0] >= 1 && p[0] <= 4 {
				copy(p[1:4], b.reserved[:3])
			}
		}
	}
	return b.Bind.Send(bufs, ep)
}

type warpDialer struct {
	statePath string
	mu        sync.Mutex
	net       *netstack.Net
	dev       *device.Device
	endpoint  string
	addrV4    string
	outer     Dialer // gool / wg-over-masque: inner WG inside outer tunnel
	label     string
	cfg       Config
}

// packetBind is a WireGuard conn.Bind over a single PacketConn
// (used for gool: inner WG packets ride the outer tunnel's UDP).
type packetBind struct {
	pc net.PacketConn
}

func (b *packetBind) Open(port uint16) ([]conn.ReceiveFunc, uint16, error) {
	fn := func(packets [][]byte, sizes []int, eps []conn.Endpoint) (int, error) {
		n, addr, err := b.pc.ReadFrom(packets[0])
		if err != nil {
			return 0, err
		}
		sizes[0] = n
		eps[0] = &packetEndpoint{addr: addr}
		return 1, nil
	}
	return []conn.ReceiveFunc{fn}, 0, nil
}
func (b *packetBind) Close() error              { return b.pc.Close() }
func (b *packetBind) SetMark(mark uint32) error { return nil }
func (b *packetBind) BatchSize() int            { return 1 }
func (b *packetBind) ParseEndpoint(s string) (conn.Endpoint, error) {
	a, err := net.ResolveUDPAddr("udp", s)
	if err != nil {
		return nil, err
	}
	return &packetEndpoint{addr: a}, nil
}
func (b *packetBind) Send(bufs [][]byte, ep conn.Endpoint) error {
	for _, p := range bufs {
		if _, err := b.pc.WriteTo(p, ep.(*packetEndpoint).addr); err != nil {
			return err
		}
	}
	return nil
}

type packetEndpoint struct{ addr net.Addr }

func (e *packetEndpoint) ClearSrc()           {}
func (e *packetEndpoint) SrcToString() string { return "" }
func (e *packetEndpoint) DstToString() string { return e.addr.String() }
func (e *packetEndpoint) DstToBytes() []byte  { return []byte(e.addr.String()) }
func (e *packetEndpoint) DstIP() netip.Addr {
	if a, ok := e.addr.(*net.UDPAddr); ok {
		if ip, ok := netip.AddrFromSlice(a.IP); ok {
			return ip
		}
	}
	return netip.Addr{}
}
func (e *packetEndpoint) SrcIP() netip.Addr { return netip.Addr{} }

func (w *warpDialer) Name() string {
	name := w.label
	if name == "" {
		name = "warp"
	}
	if w.endpoint != "" {
		return name + "(" + w.endpoint + ")"
	}
	return name
}

func (w *warpDialer) connect() (*netstack.Net, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.net != nil {
		return w.net, nil
	}
	st, err := warpRegister(w.statePath)
	if err != nil {
		return nil, err
	}
	priv, _ := base64.StdEncoding.DecodeString(st.PrivateKey)
	peer, _ := base64.StdEncoding.DecodeString(st.PeerKey)
	var addrs []netip.Addr
	for _, a := range []string{st.AddrV4, st.AddrV6} {
		if ip, err := netip.ParseAddr(a); err == nil {
			addrs = append(addrs, ip)
		}
	}
	endpoints := append(append([]string{}, warpEndpoints...), st.Endpoint)
	var lastErr error
	for _, ep := range endpoints {
		if ep == "" {
			continue
		}
		tunDev, tnet, err := netstack.CreateNetTUN(addrs,
			[]netip.Addr{netip.MustParseAddr("1.1.1.1")}, InnerMTU)
		if err != nil {
			return nil, err
		}
		if host, port, err := net.SplitHostPort(ep); err == nil && net.ParseIP(host) == nil {
			if ips, err := net.LookupIP(host); err == nil && len(ips) > 0 {
				ep = net.JoinHostPort(ips[0].String(), port)
			}
		}
		var bind conn.Bind = conn.NewDefaultBind()
		if w.outer != nil {
			pc, err := w.outer.DialUDP()
			if err != nil {
				return nil, fmt.Errorf("gool outer: %w", err)
			}
			bind = &packetBind{pc: pc}
		}
		dev := device.NewDevice(tunDev, &reservedBind{bind, st.Reserved},
			device.NewLogger(device.LogLevelError, "karun-warp: "))
		ipc := fmt.Sprintf("private_key=%s\npublic_key=%s\nendpoint=%s\nallowed_ip=0.0.0.0/0\nallowed_ip=::/0\npersistent_keepalive_interval=25\n",
			hex.EncodeToString(priv), hex.EncodeToString(peer), ep)
		if err := dev.IpcSet(ipc); err != nil {
			dev.Close()
			lastErr = err
			continue
		}
		if w.cfg.Opener != "" && w.cfg.Opener != "off" || w.cfg.Noize != "" && w.cfg.Noize != "off" {
			if ua, err := net.ResolveUDPAddr("udp", ep); err == nil {
				if pc, err := net.ListenUDP("udp", nil); err == nil {
					sendOpener(w.cfg.Opener, pc, ua)
					sendNoize(w.cfg.Noize, pc, ua)
					pc.Close()
				}
			}
		}
		if err := dev.Up(); err != nil {
			dev.Close()
			lastErr = err
			continue
		}
		// endpoint scan/probe: TCP to 1.1.1.1:53 through the tunnel
		ctx, cancel := context.WithTimeout(context.Background(), scanFor(w.cfg.Scan).Timeout*2)
		c, err := tnet.DialContext(ctx, "tcp", "1.1.1.1:53")
		cancel()
		if err != nil {
			log.Printf("warp endpoint %s FAIL: %v", ep, err)
			dev.Close()
			lastErr = err
			continue
		}
		c.Close()
		log.Printf("warp endpoint %s OK", ep)
		w.net, w.dev, w.endpoint, w.addrV4 = tnet, dev, ep, st.AddrV4
		return tnet, nil
	}
	return nil, fmt.Errorf("warp: no endpoint answered (UDP filtered?): %w", lastErr)
}

func (w *warpDialer) DialTCP(addr string) (net.Conn, error) {
	n, err := w.connect()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	return n.DialContext(ctx, "tcp", addr)
}

func (w *warpDialer) DialUDP() (net.PacketConn, error) {
	n, err := w.connect()
	if err != nil {
		return nil, err
	}
	// netstack ListenUDP panics on an empty address in this version;
	// bind to the assigned WARP IPv4 address instead.
	ip := net.ParseIP(w.addrV4)
	if ip == nil {
		return nil, fmt.Errorf("warp: no assigned IPv4 address for UDP")
	}
	return n.ListenUDP(&net.UDPAddr{IP: ip})
}
