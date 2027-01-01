package main

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/json"
	"encoding/pem"
	"flag"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
)

// Karun (کارون) — original carrier engine for OpenWrt, inspired by the
// Aether pattern (one tunnel, other engines chained through it) but
// written from scratch. Differences that matter:
//   - TUN full tunnel + SOCKS5 with real UDP ASSOCIATE (UDP is carried)
//   - inner MTU 1200 + MSS clamp, so chained WireGuard/NordLynx fit
//   - no silent drops: every drop is counted and logged with a reason
//   - transports auto-probed, first working one wins

type Config struct {
	Transports []string `json:"transports"`
	SNI        string   `json:"sni"`
	Insecure   bool     `json:"insecure"`
	SocksListen string  `json:"socks_listen"`
	TUN        string   `json:"tun"`
	ProbeAddr  string   `json:"probe_addr"`
	WarpState  string   `json:"warp_state"`
	// Aether-style options (original Karun implementation)
	Mode         string `json:"mode"`          // auto|masque|wireguard|gool|gool-foreign|warp-in-warp|masque-in-masque|wg-over-masque
	Transport    string `json:"transport"`     // h3|h2
	HandshakeVia string `json:"handshake_via"` // direct|masque|warp|psiphon|tor
	H2Peer       string `json:"h2_peer"`
	DataCheck    bool   `json:"data_check"`
	ValidateSecs int    `json:"validate_secs"`
	StartupSecs  int    `json:"startup_secs"`
	ReconnectSecs int   `json:"reconnect_secs"`
	DNS          string `json:"dns"`
	SNIMode      string `json:"sni_mode"` // free|auto
	Fragment     bool   `json:"fragment"`
	FragmentSize int    `json:"fragment_size"`  // 8-16
	FragmentDelay int   `json:"fragment_delay"` // 2-10 ms
	ECH          string `json:"ech"`            // off|auto|manual
	ECHDomain    string `json:"ech_domain"`
	ECHDNS       string `json:"ech_dns"`
	ECHGrease    bool   `json:"ech_grease"`
	Scan         string `json:"scan"` // turbo|balanced|thorough|verified|ironclad
	IPVersion    string `json:"ip_version"` // v4|v6|both
	Noize        string `json:"noize"`      // off|light|medium|heavy|burst|stealth
	Opener       string `json:"opener"`     // auto|stun|quic-v2|off
	Fingerprint  string `json:"fingerprint"` // chrome|firefox|safari|edge|random
	Endpoint     string `json:"endpoint"`
	GoolEndpoint string `json:"gool_endpoint"`
	ExitLoc      string `json:"exit_loc"` // auto|NL|GB|FI|US|DE|FR|...
	NAT64        string `json:"nat64"`    // off|NL|GB|FI|US
	CarrierProfile string `json:"carrier_profile"`
	PsiphonTick  bool   `json:"psiphon_tick"`
	PsiphonMode  string `json:"psiphon_mode"` // chain|reverse|only
	TorTick      bool   `json:"tor_tick"`
	TorMode      string `json:"tor_mode"` // chain|reverse|only
	ZeroTrustJWT string `json:"zerotrust_jwt"`
	LanBypass    bool   `json:"lan_bypass"`
	KillSwitch   bool   `json:"kill_switch"`
}

func loadConfig(path string) Config {
	cfg := Config{SocksListen: "0.0.0.0:1819", ProbeAddr: "1.1.1.1:53", WarpState: "/etc/karun-warp.json"}
	if b, err := os.ReadFile(path); err == nil {
		json.Unmarshal(b, &cfg)
	}
	switch cfg.Mode {
	case "masque":
		cfg.Transports = []string{"masque"}
	case "wireguard":
		cfg.Transports = []string{"warp"}
	case "gool", "warp-in-warp":
		cfg.Transports = []string{"gool"}
	case "gool-foreign":
		cfg.Transports = []string{"gool", "masque"}
	case "masque-in-masque":
		cfg.Transports = []string{"masque-in-masque"}
	case "wg-over-masque":
		cfg.Transports = []string{"wg-masque"}
	case "auto":
		cfg.Transports = []string{"masque", "warp", "gool", "wg-masque", "xray", "psiphon", "tor", "direct"}
	}
	if cfg.PsiphonTick && cfg.PsiphonMode == "only" {
		cfg.Transports = []string{"psiphon"}
	}
	if cfg.TorTick && cfg.TorMode == "only" {
		cfg.Transports = []string{"tor"}
	}
	if len(cfg.Transports) == 0 {
		cfg.Transports = []string{"masque", "warp", "direct"}
	}
	return cfg
}

func makeDialer(spec string, cfg Config) (Dialer, error) {
	switch {
	case spec == "warp":
		return &warpDialer{statePath: cfg.WarpState, cfg: cfg}, nil
	case spec == "masque" || strings.HasPrefix(spec, "masque://"):
		return masqueTransportCfg(cfg), nil
	case spec == "gool":
		// Warp-in-Warp: inner WARP (own account) inside outer WARP.
		return &warpDialer{statePath: "/etc/karun-gool.json", label: "gool",
			outer: &warpDialer{statePath: cfg.WarpState, cfg: cfg}, cfg: cfg}, nil
	case spec == "masque-in-masque":
		return &warpDialer{statePath: "/etc/karun-mim.json", label: "masque-in-masque",
			outer: masqueTransportCfg(cfg), cfg: cfg}, nil
	case spec == "tor":
		return torTransport(), nil
	case spec == "wg-masque":
		// WireGuard (WARP account) carried inside MASQUE CONNECT-IP.
		return &warpDialer{statePath: "/etc/karun-wg-masque.json", label: "wg-masque",
			outer: masqueTransportCfg(cfg), cfg: cfg}, nil
	case spec == "xray" || strings.HasPrefix(spec, "xray://"):
		return xrayTransport(strings.TrimPrefix(spec, "xray://")), nil
	case spec == "psiphon" || strings.HasPrefix(spec, "psiphon://"):
		return psiphonTransport(strings.TrimPrefix(spec, "psiphon://")), nil
	case spec == "direct":
		return directDialer{}, nil
	case strings.HasPrefix(spec, "socks5://"):
		host, user, pass := parseHostUser(spec[len("socks5://"):])
		return &socksDialer{server: host, user: user, pass: pass}, nil
	case strings.HasPrefix(spec, "http://"):
		host, user, pass := parseHostUser(spec[len("http://"):])
		return &httpDialer{server: host, user: user, pass: pass}, nil
	case strings.HasPrefix(spec, "tls://"):
		return &muxDialer{kind: "tls", server: spec[len("tls://"):], sni: cfg.SNI, insecure: cfg.Insecure}, nil
	case strings.HasPrefix(spec, "ws://"):
		return &muxDialer{kind: "ws", server: spec[len("ws://"):], sni: cfg.SNI}, nil
	}
	return nil, fmt.Errorf("unknown transport %q (want warp|xray|psiphon|direct|socks5://|http://|tls://|ws://)", spec)
}

func parseHostUser(s string) (host, user, pass string) {
	if i := strings.LastIndex(s, "@"); i >= 0 {
		cred := s[:i]
		host = s[i+1:]
		if j := strings.Index(cred, ":"); j >= 0 {
			user, pass = cred[:j], cred[j+1:]
		} else {
			user = cred
		}
		return
	}
	return s, "", ""
}

// probe tries TCP + UDP(DNS) through a transport. Both must work for the
// transport to be chosen, so UDP-only protocols are never stranded.
func probe(d Dialer, probeAddr string) error {
	c, err := d.DialTCP(probeAddr)
	if err != nil {
		return fmt.Errorf("tcp: %w", err)
	}
	c.Close()
	pc, err := d.DialUDP()
	if err != nil {
		return fmt.Errorf("udp: %w", err)
	}
	defer pc.Close()
	host, port, _ := net.SplitHostPort(probeAddr)
	ua := &net.UDPAddr{IP: net.ParseIP(host), Port: atoi(port)}
	// minimal DNS query for example.com A
	q := []byte{0x12, 0x34, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0,
		7, 'e', 'x', 'a', 'm', 'p', 'l', 'e', 3, 'c', 'o', 'm', 0, 0, 1, 0, 1}
	pc.SetDeadline(time.Now().Add(5 * time.Second))
	if _, err := pc.WriteTo(q, ua); err != nil {
		return fmt.Errorf("udp write: %w", err)
	}
	buf := make([]byte, 512)
	if _, _, err := pc.ReadFrom(buf); err != nil {
		return fmt.Errorf("udp dns reply: %w", err)
	}
	return nil
}

func atoi(s string) int {
	n := 0
	for _, ch := range s {
		if ch >= '0' && ch <= '9' {
			n = n*10 + int(ch-'0')
		}
	}
	return n
}

func pickDialer(cfg Config) Dialer {
	for _, spec := range cfg.Transports {
		d, err := makeDialer(spec, cfg)
		if err != nil {
			log.Printf("transport %s: %v", spec, err)
			continue
		}
		if err := probe(d, cfg.ProbeAddr); err != nil {
			stats.ProbeFail.Add(1)
			log.Printf("probe FAIL %s: %v", d.Name(), err)
			continue
		}
		stats.ProbeOK.Add(1)
		log.Printf("probe OK %s — selected", d.Name())
		return d
	}
	log.Printf("WARNING: no transport passed probe; using first configured anyway")
	d, _ := makeDialer(cfg.Transports[0], cfg)
	if d == nil {
		d = directDialer{}
	}
	return d
}

func main() {
	log.SetFlags(log.LstdFlags)
	if len(os.Args) < 2 {
		fmt.Println("usage: karun <run|serve|probe|status> [-config /etc/karun.json] [-listen addr] [-cert f -key f]")
		os.Exit(2)
	}
	if err := verifyIdentity(); err != nil { fmt.Fprintln(os.Stderr, err); os.Exit(1) }
	cmd := os.Args[1]
	fs := flag.NewFlagSet(cmd, flag.ExitOnError)
	cfgPath := fs.String("config", "/etc/karun.json", "config file")
	listen := fs.String("listen", "", "serve listen address")
	certF := fs.String("cert", "", "TLS cert file (serve)")
	keyF := fs.String("key", "", "TLS key file (serve)")
	fs.Parse(os.Args[2:])
	cfg := loadConfig(*cfgPath)

	switch cmd {
	case "status":
		fmt.Printf(`{"version":"1.0.0","inner_mtu":%d,"transports":%q,"stats":%s}`+"\n",
			InnerMTU, cfg.Transports, statsJSON())
	case "probe":
		for _, spec := range cfg.Transports {
			d, err := makeDialer(spec, cfg)
			if err != nil {
				fmt.Printf("%s ERROR %v\n", spec, err)
				continue
			}
			if err := probe(d, cfg.ProbeAddr); err != nil {
				fmt.Printf("%s FAIL %v\n", d.Name(), err)
			} else {
				fmt.Printf("%s OK (tcp+udp)\n", d.Name())
			}
		}
	case "run":
		d := pickDialer(cfg)
		ln, err := net.Listen("tcp", cfg.SocksListen)
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("karun socks5 (tcp+udp) on %s via %s, inner MTU %d", cfg.SocksListen, d.Name(), InnerMTU)
		go func() {
			srv := &socksServer{dialer: d}
			log.Fatal(srv.serve(ln))
		}()
		if cfg.TUN != "" {
			log.Printf("karun TUN %s up", cfg.TUN)
			log.Fatal(runTUN(cfg.TUN, d))
		}
		select {}
	case "serve":
		addr := *listen
		if addr == "" {
			addr = ":8443"
		}
		serve(addr, *certF, *keyF)
	default:
		fmt.Println("unknown command", cmd)
		os.Exit(2)
	}
}

// serve = far end of tls:// and ws:// transports (run on a VPS).
func serve(addr, certF, keyF string) {
	mux := http.NewServeMux()
	mux.HandleFunc("/karun", func(w http.ResponseWriter, r *http.Request) {
		c, err := wsAccept(w, r)
		if err != nil {
			log.Printf("ws accept: %v", err)
			return
		}
		log.Printf("ws client %s", c.RemoteAddr())
		newMuxSession(c, true)
	})
	// TLS listener with self-signed cert if none given.
	var cert tls.Certificate
	var err error
	if certF != "" {
		cert, err = tls.LoadX509KeyPair(certF, keyF)
	} else {
		cert, err = selfSigned()
	}
	if err != nil {
		log.Fatal(err)
	}
	ln, err := tls.Listen("tcp", addr, &tls.Config{Certificates: []tls.Certificate{cert}})
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("karun serve tls+ws on %s", addr)
	// Peek first bytes: HTTP GET = websocket, else raw mux over TLS.
	for {
		c, err := ln.Accept()
		if err != nil {
			log.Printf("accept: %v", err)
			continue
		}
		go func(c net.Conn) {
			c.SetReadDeadline(time.Now().Add(10 * time.Second))
			buf := make([]byte, 4)
			n, err := c.Read(buf)
			c.SetReadDeadline(time.Time{})
			if err != nil {
				c.Close()
				return
			}
			pc := &prefixConn{Conn: c, buf: buf[:n]}
			if strings.HasPrefix(string(buf[:n]), "GET ") {
				srv := &http.Server{Handler: mux}
				srv.Serve(&oneShotListener{c: pc})
			} else {
				log.Printf("tls mux client %s", c.RemoteAddr())
				newMuxSession(pc, true)
			}
		}(c)
	}
}

type prefixConn struct {
	net.Conn
	buf []byte
}

func (p *prefixConn) Read(b []byte) (int, error) {
	if len(p.buf) > 0 {
		n := copy(b, p.buf)
		p.buf = p.buf[n:]
		return n, nil
	}
	return p.Conn.Read(b)
}

type oneShotListener struct {
	c    net.Conn
	done bool
}

func (l *oneShotListener) Accept() (net.Conn, error) {
	if l.done {
		return nil, fmt.Errorf("done")
	}
	l.done = true
	return l.c, nil
}
func (l *oneShotListener) Close() error   { return nil }
func (l *oneShotListener) Addr() net.Addr { return l.c.LocalAddr() }

func selfSigned() (tls.Certificate, error) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return tls.Certificate{}, err
	}
	tmpl := x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "karun"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(365 * 24 * time.Hour),
		KeyUsage:     x509.KeyUsageKeyEncipherment | x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"karun"},
	}
	der, err := x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &key.PublicKey, key)
	if err != nil {
		return tls.Certificate{}, err
	}
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	return tls.X509KeyPair(certPEM, keyPEM)
}
