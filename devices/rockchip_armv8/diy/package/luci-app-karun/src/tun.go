package main

import (
	"context"
	"fmt"
	"log"
	"net"
	"os"
	"os/exec"
	"syscall"
	"unsafe"

	"github.com/sagernet/gvisor/pkg/buffer"
	"github.com/sagernet/gvisor/pkg/tcpip"
	"github.com/sagernet/gvisor/pkg/tcpip/adapters/gonet"
	"github.com/sagernet/gvisor/pkg/tcpip/header"
	"github.com/sagernet/gvisor/pkg/tcpip/link/channel"
	"github.com/sagernet/gvisor/pkg/tcpip/network/ipv4"
	"github.com/sagernet/gvisor/pkg/tcpip/network/ipv6"
	"github.com/sagernet/gvisor/pkg/tcpip/stack"
	"github.com/sagernet/gvisor/pkg/tcpip/transport/tcp"
	"github.com/sagernet/gvisor/pkg/tcpip/transport/udp"
	"github.com/sagernet/gvisor/pkg/waiter"
)

// TUN full-tunnel data plane using a userspace TCP/IP stack (gVisor
// netstack): TCP and UDP both terminate here and are re-dialed through
// the chosen Karun transport. Nothing is discarded without a counter.
func runTUN(name string, dialer Dialer) error {
	f, err := openTUN(name)
	if err != nil {
		return err
	}
	defer f.Close()
	// Address + MTU + up. Inner MTU 1200 leaves room for chained engines.
	for _, args := range [][]string{
		{"addr", "add", "10.99.0.1/24", "dev", name},
		{"link", "set", "dev", name, "mtu", fmt.Sprint(InnerMTU), "up"},
	} {
		if out, err := exec.Command("ip", args...).CombinedOutput(); err != nil {
			log.Printf("ip %v: %v %s", args, err, out)
		}
	}

	s := stack.New(stack.Options{
		NetworkProtocols:   []stack.NetworkProtocolFactory{ipv4.NewProtocol, ipv6.NewProtocol},
		TransportProtocols: []stack.TransportProtocolFactory{tcp.NewProtocol, udp.NewProtocol},
	})
	ep := channel.New(1024, InnerMTU, "")
	if err := s.CreateNIC(1, ep); err != nil {
		return fmt.Errorf("CreateNIC: %v", err)
	}
	s.SetPromiscuousMode(1, true)
	s.SetSpoofing(1, true)
	s.SetRouteTable([]tcpip.Route{
		{Destination: header.IPv4EmptySubnet, NIC: 1},
		{Destination: header.IPv6EmptySubnet, NIC: 1},
	})

	tcpFwd := tcp.NewForwarder(s, 0, 1024, func(r *tcp.ForwarderRequest) {
		id := r.ID()
		dst := net.JoinHostPort(id.LocalAddress.String(), fmt.Sprint(id.LocalPort))
		var wq waiter.Queue
		epc, err := r.CreateEndpoint(&wq)
		if err != nil {
			drop("dial", "tun tcp endpoint %s: %v", dst, err)
			r.Complete(true)
			return
		}
		r.Complete(false)
		local := gonet.NewTCPConn(&wq, epc)
		go func() {
			defer local.Close()
			remote, err := dialer.DialTCP(dst)
			if err != nil {
				drop("dial", "tun tcp %s via %s: %v", dst, dialer.Name(), err)
				return
			}
			defer remote.Close()
			stats.TCPConns.Add(1)
			relay(local, remote)
		}()
	})
	s.SetTransportProtocolHandler(tcp.ProtocolNumber, tcpFwd.HandlePacket)

	udpFwd := udp.NewForwarder(s, func(r *udp.ForwarderRequest) bool {
		id := r.ID()
		var wq waiter.Queue
		epc, err := r.CreateEndpoint(&wq)
		if err != nil {
			drop("dial", "tun udp endpoint: %v", err)
			return false
		}
		local := gonet.NewUDPConn(&wq, epc)
		dst := &net.UDPAddr{IP: net.ParseIP(id.LocalAddress.String()), Port: int(id.LocalPort)}
		go func() {
			defer local.Close()
			up, err := dialer.DialUDP()
			if err != nil {
				drop("dial", "tun udp via %s: %v", dialer.Name(), err)
				return
			}
			defer up.Close()
			stats.UDPSessions.Add(1)
			go func() {
				buf := make([]byte, 65535)
				for {
					n, _, err := up.ReadFrom(buf)
					if err != nil {
						return
					}
					if _, err := local.Write(buf[:n]); err != nil {
						return
					}
					stats.BytesDown.Add(int64(n))
				}
			}()
			buf := make([]byte, 65535)
			for {
				n, err := local.Read(buf)
				if err != nil {
					return
				}
				if _, err := up.WriteTo(buf[:n], dst); err != nil {
					drop("dial", "tun udp write %s: %v", dst, err)
					return
				}
				stats.BytesUp.Add(int64(n))
			}
		}()
		return true
	})
	s.SetTransportProtocolHandler(udp.ProtocolNumber, udpFwd.HandlePacket)

	// stack -> TUN
	go func() {
		for {
			pkt := ep.ReadContext(context.Background())
			if pkt == nil {
				return
			}
			b := pkt.ToBuffer()
			data := b.Flatten()
			pkt.DecRef()
			if len(data) > InnerMTU {
				drop("mtu", "tun outbound %d > %d", len(data), InnerMTU)
				continue
			}
			if _, err := f.Write(data); err != nil {
				drop("other", "tun write: %v", err)
			}
		}
	}()

	// TUN -> stack
	buf := make([]byte, 65535)
	for {
		n, err := f.Read(buf)
		if err != nil {
			return err
		}
		pkt := make([]byte, n)
		copy(pkt, buf[:n])
		clampMSS(pkt, MaxMSS)
		if !checkMTU(pkt, InnerMTU+200) { // allow some headroom, counted above
			continue
		}
		var proto tcpip.NetworkProtocolNumber
		switch pkt[0] >> 4 {
		case 4:
			proto = ipv4.ProtocolNumber
		case 6:
			proto = ipv6.ProtocolNumber
		default:
			drop("proto", "tun packet ip version %d", pkt[0]>>4)
			continue
		}
		pb := stack.NewPacketBuffer(stack.PacketBufferOptions{
			Payload: buffer.MakeWithData(pkt),
		})
		ep.InjectInbound(proto, pb)
		pb.DecRef()
	}
}

func openTUN(name string) (*os.File, error) {
	f, err := os.OpenFile("/dev/net/tun", os.O_RDWR, 0)
	if err != nil {
		return nil, err
	}
	var ifr [40]byte
	copy(ifr[:], name)
	// IFF_TUN | IFF_NO_PI
	flags := uint16(0x0001 | 0x1000)
	ifr[16] = byte(flags)
	ifr[17] = byte(flags >> 8)
	_, _, errno := syscall.Syscall(syscall.SYS_IOCTL, f.Fd(),
		uintptr(0x400454ca), uintptr(unsafe.Pointer(&ifr[0])))
	if errno != 0 {
		f.Close()
		return nil, fmt.Errorf("TUNSETIFF: %v", errno)
	}
	return f, nil
}
