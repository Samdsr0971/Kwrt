package main

import (
	"encoding/json"
	"log"
	"sync/atomic"
)

// Nothing is dropped silently in Karun: every drop increments a named
// counter and is logged with its reason.
type Stats struct {
	TCPConns     atomic.Int64
	UDPSessions  atomic.Int64
	BytesUp      atomic.Int64
	BytesDown    atomic.Int64
	DropsMTU     atomic.Int64
	DropsBuffer  atomic.Int64
	DropsDial    atomic.Int64
	DropsProto   atomic.Int64
	DropsOther   atomic.Int64
	ProbeOK      atomic.Int64
	ProbeFail    atomic.Int64
}

var stats Stats

func drop(kind string, format string, args ...any) {
	switch kind {
	case "mtu":
		stats.DropsMTU.Add(1)
	case "buffer":
		stats.DropsBuffer.Add(1)
	case "dial":
		stats.DropsDial.Add(1)
	case "proto":
		stats.DropsProto.Add(1)
	default:
		stats.DropsOther.Add(1)
	}
	log.Printf("DROP[%s] "+format, append([]any{kind}, args...)...)
}

func statsJSON() string {
	m := map[string]int64{
		"tcp_conns":    stats.TCPConns.Load(),
		"udp_sessions": stats.UDPSessions.Load(),
		"bytes_up":     stats.BytesUp.Load(),
		"bytes_down":   stats.BytesDown.Load(),
		"drops_mtu":    stats.DropsMTU.Load(),
		"drops_buffer": stats.DropsBuffer.Load(),
		"drops_dial":   stats.DropsDial.Load(),
		"drops_proto":  stats.DropsProto.Load(),
		"drops_other":  stats.DropsOther.Load(),
		"probe_ok":     stats.ProbeOK.Load(),
		"probe_fail":   stats.ProbeFail.Load(),
	}
	b, _ := json.Marshal(m)
	return string(b)
}
