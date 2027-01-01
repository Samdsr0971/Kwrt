package main

import "encoding/binary"

// Inner MTU is deliberately small (1200) so chained engines
// (WireGuard/NordLynx/OpenVPN) fit inside Karun without fragmentation.
// Aether used 1280/1200 but dropped oversize packets silently;
// Karun clamps MSS and counts/logs anything still too big.
const InnerMTU = 1200
const MaxMSS = InnerMTU - 40 // IPv4+TCP headers

// clampMSS rewrites the MSS option in a TCP SYN packet (IPv4) in place.
// Returns true if the packet was a SYN with an MSS option.
func clampMSS(pkt []byte, mss int) bool {
	if len(pkt) < 20 || pkt[0]>>4 != 4 {
		return false
	}
	ihl := int(pkt[0]&0x0f) * 4
	if len(pkt) < ihl+20 || pkt[9] != 6 { // TCP
		return false
	}
	tcp := pkt[ihl:]
	if tcp[13]&0x02 == 0 { // not SYN
		return false
	}
	doff := int(tcp[12]>>4) * 4
	if doff < 20 || len(tcp) < doff {
		return false
	}
	opts := tcp[20:doff]
	changed := false
	for i := 0; i+1 < len(opts); {
		kind := opts[i]
		if kind == 0 {
			break
		}
		if kind == 1 {
			i++
			continue
		}
		l := int(opts[i+1])
		if l < 2 || i+l > len(opts) {
			break
		}
		if kind == 2 && l == 4 {
			cur := int(binary.BigEndian.Uint16(opts[i+2 : i+4]))
			if cur > mss {
				binary.BigEndian.PutUint16(opts[i+2:i+4], uint16(mss))
				changed = true
			}
		}
		i += l
	}
	if changed {
		// Fix TCP checksum.
		tcp[16], tcp[17] = 0, 0
		sum := checksum(pkt[12:20], tcp)
		binary.BigEndian.PutUint16(tcp[16:18], sum)
	}
	return changed
}

func checksum(srcDst, tcp []byte) uint16 {
	var sum uint32
	// pseudo header
	for i := 0; i+1 < len(srcDst); i += 2 {
		sum += uint32(binary.BigEndian.Uint16(srcDst[i : i+2]))
	}
	sum += 6 // protocol TCP
	sum += uint32(len(tcp))
	for i := 0; i+1 < len(tcp); i += 2 {
		sum += uint32(binary.BigEndian.Uint16(tcp[i : i+2]))
	}
	if len(tcp)%2 == 1 {
		sum += uint32(tcp[len(tcp)-1]) << 8
	}
	for sum>>16 != 0 {
		sum = (sum & 0xffff) + (sum >> 16)
	}
	return uint16(^sum)
}

// checkMTU reports (and counts) a packet larger than the inner MTU.
// Callers must fragment or reject explicitly — never drop silently.
func checkMTU(pkt []byte, mtu int) bool {
	if len(pkt) > mtu {
		drop("mtu", "packet %d bytes > inner MTU %d", len(pkt), mtu)
		return false
	}
	return true
}
