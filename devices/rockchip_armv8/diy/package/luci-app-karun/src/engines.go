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
