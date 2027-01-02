package main

import (
	"strings"
	"testing"
	"time"
)

func TestOpenAndPassword(t *testing.T) {
	payload := []byte("vless://example")
	blob, err := sealWithPassword(payload, "NG-TEST-KEY", false, 0, "Test")
	if err != nil {
		t.Fatal(err)
	}
	c, err := parseContainer(blob)
	if err != nil {
		t.Fatal(err)
	}
	if !c.PasswordProtected || c.NameEn != "Test" {
		t.Fatalf("meta %+v", c.meta)
	}
	if _, err := c.open("wrong"); err != errWrongPass {
		t.Fatalf("wrong pass err=%v", err)
	}
	out, err := c.open("NG-TEST-KEY")
	if err != nil || string(out) != string(payload) {
		t.Fatalf("open %s %v", out, err)
	}
}

func TestExpiredAndMalformed(t *testing.T) {
	blob, _ := sealOpen([]byte("x"), meta{NameEn: "E", NameFa: "E", ExpiresAt: time.Now().Add(-time.Hour).UnixMilli()})
	c, err := parseContainer(blob)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.open(""); err != errExpired {
		t.Fatalf("expired err=%v", err)
	}
	if _, err := parseContainer([]byte("junkjunkjunk")); err == nil {
		t.Fatal("malformed accepted")
	}
	if _, err := decodeLink("nrg://!!!"); err == nil {
		t.Fatal("bad link accepted")
	}
}

func TestDeviceBoundAndReseal(t *testing.T) {
	blob, _ := sealWithPassword([]byte("payload-data"), "NG-K\x00device-A", true, 0, "D")
	c, err := parseContainer(blob)
	if err != nil || !c.DeviceBound {
		t.Fatalf("parse %v %+v", err, c)
	}
	out, err := c.open("NG-K\x00device-A")
	if err != nil {
		t.Fatal(err)
	}
	resealed, err := sealOpen(out, c.meta)
	if err != nil {
		t.Fatal(err)
	}
	c2, err := parseContainer(resealed)
	if err != nil || c2.PasswordProtected || c2.DeviceBound {
		t.Fatalf("reseal %+v %v", c2, err)
	}
	out2, err := c2.open("")
	if err != nil || !strings.Contains(string(out2), "payload") {
		t.Fatalf("reseal open %v", err)
	}
}

func TestRelayParse(t *testing.T) {
	link := extractLink("see nrg://r.abc12345@relay.example.com please")
	if link == "" || !strings.Contains(link, "r.abc12345@") {
		t.Fatalf("link=%q", link)
	}
	if validHost("127.0.0.1") || validHost("localhost") || !validHost("relay.example.com") {
		t.Fatal("host validation")
	}
}
