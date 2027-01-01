package main

// Xray and Psiphon transports.
//
// Xray: the real Xray core binary is bundled in the ipk (/usr/bin/xray).
// Karun generates a config with a SOCKS5 inbound (TCP+UDP) and the user's
// outbound (VLESS/VMess/Trojan/Shadowsocks/...) from
// /etc/karun-xray-outbound.json, launches xray, and dials through it.
// UDP is forwarded by Xray's socks inbound (udp:true), not dropped.
//
// Psiphon: Psiphon tunnel-core is not embeddable as a small library here
// (huge dependency tree + signed server entries), so Karun runs an
// external psiphon binary if present (/usr/bin/psiphon, config
// /etc/karun-psiphon.json) which exposes a SOCKS5 proxy, and dials
// through it. If the binary is absent the transport fails loudly.

import (
	"encoding/json"
	"fmt"
	"log"
	"net"
	"os"
	"os/exec"
	"sync"
	"time"
)

type externalSocks struct {
	name    string
	bin     string
	args    []string
	socks   string
	once    sync.Once
	err     error
	dialer  *socksDialer
	prepare func() error
}

func (e *externalSocks) Name() string { return e.name }

func (e *externalSocks) start() error {
	e.once.Do(func() {
		if _, err := os.Stat(e.bin); err != nil {
			e.err = fmt.Errorf("%s: binary %s not found (not bundled/installed)", e.name, e.bin)
			return
		}
		if e.prepare != nil {
			if err := e.prepare(); err != nil {
				e.err = err
				return
			}
		}
		cmd := exec.Command(e.bin, e.args...)
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Start(); err != nil {
			e.err = fmt.Errorf("%s: start: %w", e.name, err)
			return
		}
		go cmd.Wait()
		host, _, _ := net.SplitHostPort(e.socks)
		_ = host
		for i := 0; i < 50; i++ {
			c, err := net.DialTimeout("tcp", e.socks, time.Second)
			if err == nil {
				c.Close()
				e.dialer = &socksDialer{server: e.socks}
				log.Printf("%s: up, socks %s", e.name, e.socks)
				return
			}
			time.Sleep(200 * time.Millisecond)
		}
		e.err = fmt.Errorf("%s: socks %s never came up", e.name, e.socks)
	})
	return e.err
}

func (e *externalSocks) DialTCP(addr string) (net.Conn, error) {
	if err := e.start(); err != nil {
		return nil, err
	}
	return e.dialer.DialTCP(addr)
}
func (e *externalSocks) DialUDP() (net.PacketConn, error) {
	if err := e.start(); err != nil {
		return nil, err
	}
	return e.dialer.DialUDP()
}

func xrayTransport(outboundPath string) Dialer {
	if outboundPath == "" {
		outboundPath = "/etc/karun-xray-outbound.json"
	}
	cfgPath := "/tmp/karun-xray.json"
	return &externalSocks{
		name: "xray", bin: "/usr/bin/xray",
		args: []string{"run", "-c", cfgPath}, socks: "127.0.0.1:10808",
		prepare: func() error {
			raw, err := os.ReadFile(outboundPath)
			if err != nil {
				return fmt.Errorf("xray: put your outbound (vless/vmess/trojan/ss) JSON in %s: %w", outboundPath, err)
			}
			var outbound json.RawMessage = raw
			cfg := map[string]any{
				"log": map[string]any{"loglevel": "warning"},
				"inbounds": []any{map[string]any{
					"tag": "karun-in", "listen": "127.0.0.1", "port": 10808,
					"protocol": "socks",
					"settings": map[string]any{"udp": true},
				}},
				"outbounds": []json.RawMessage{outbound},
			}
			b, err := json.Marshal(cfg)
			if err != nil {
				return err
			}
			return os.WriteFile(cfgPath, b, 0600)
		},
	}
}

func psiphonTransport(cfgPath string) Dialer {
	if cfgPath == "" {
		cfgPath = "/etc/karun-psiphon.json"
	}
	// psiphon-tunnel-core console client: -config file, exposes
	// LocalSocksProxyPort from that config (default 10809 in our sample).
	return &externalSocks{
		name: "psiphon", bin: "/usr/bin/psiphon",
		args: []string{"-config", cfgPath}, socks: "127.0.0.1:10809",
	}
}

// MASQUE: Cloudflare WARP CONNECT-IP over HTTP/3 (RFC 9484), via the
// bundled usque core (/usr/bin/usque, upstream binary like Xray).
// Karun registers a MASQUE device on first use and runs its SOCKS5
// (TCP+UDP) on 127.0.0.1:1822. Original Karun integration code.
func masqueTransport(cfgPath string) Dialer {
	if cfgPath == "" {
		cfgPath = "/etc/karun-masque.json"
	}
	return &externalSocks{
		name: "masque", bin: "/usr/bin/usque",
		args:  []string{"-c", cfgPath, "socks", "-b", "127.0.0.1", "-p", "1822"},
		socks: "127.0.0.1:1822",
		prepare: func() error {
			if _, err := os.Stat(cfgPath); err == nil {
				return nil
			}
			cmd := exec.Command("/usr/bin/usque", "-c", cfgPath, "register")
			cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
			if err := cmd.Run(); err != nil {
				return fmt.Errorf("masque register: %w", err)
			}
			return nil
		},
	}
}

// Tor: external tor daemon (/usr/bin/tor) with generated torrc,
// SOCKS5 on 127.0.0.1:1820. Tor carries TCP only; UDP fails loudly
// in probe (DNS over TCP), never silently.
func torTransport() Dialer {
	torrc := "/tmp/karun-torrc"
	return &externalSocks{
		name: "tor", bin: "/usr/bin/tor",
		args:  []string{"-f", torrc},
		socks: "127.0.0.1:1820",
		prepare: func() error {
			os.MkdirAll("/tmp/karun-tor", 0700)
			return os.WriteFile(torrc, []byte(
				"SocksPort 127.0.0.1:1820\nDataDirectory /tmp/karun-tor\nLog notice stdout\n"), 0600)
		},
	}
}

func masqueTransportCfg(cfg Config) Dialer {
	sni := cfg.SNI
	if cfg.SNIMode == "auto" || sni == "" {
		sni = sniAutoList[0]
	}
	args := []string{"-c", "/etc/karun-masque.json", "socks",
		"-b", "127.0.0.1", "-p", "1822", "-s", sni}
	if cfg.IPVersion == "v6" {
		args = append(args, "-6")
	}
	if cfg.DNS != "" {
		args = append(args, "-d", cfg.DNS)
	}
	return &externalSocks{
		name: "masque", bin: "/usr/bin/usque",
		args: args, socks: "127.0.0.1:1822",
		prepare: func() error {
			if _, err := os.Stat("/etc/karun-masque.json"); err == nil {
				return nil
			}
			reg := []string{"-c", "/etc/karun-masque.json", "register", "-a", "-n", "Karun"}
			if cfg.ZeroTrustJWT != "" {
				reg = append(reg, "--jwt", cfg.ZeroTrustJWT)
			}
			cmd := exec.Command("/usr/bin/usque", reg...)
			cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
			if err := cmd.Run(); err != nil {
				return fmt.Errorf("masque register: %w", err)
			}
			return nil
		},
	}
}
