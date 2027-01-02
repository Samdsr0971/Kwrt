// narcic-nrg: opens Valid NarcicGateway locked configs (nrg:// / zsx://)
// on the modem, following NarcicGateway source crypto/NrgLink.kt,
// crypto/ZsxCrypto.kt, data/config/NrgRelay.kt. Payload and user key
// are never printed; metadata (peek) only.
package main

import (
	"bytes"
	"compress/zlib"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

var (
	errTamper    = errors.New("tamper")
	errLegacy    = errors.New("legacy")
	errVersion   = errors.New("version")
	errExpired   = errors.New("expired")
	errPassReq   = errors.New("password-required")
	errWrongPass = errors.New("wrong-password")
	errRelayKey  = errors.New("relay-key-required")
	errRelay404  = errors.New("relay-not-found")
	errRelay409  = errors.New("relay-claimed")
)

func openKey() []byte {
	h := sha256.Sum256([]byte("NarcicGeteway .zsx v2"))
	return h[:]
}

type meta struct {
	PasswordProtected bool   `json:"passwordProtected"`
	DeviceBound       bool   `json:"deviceBound"`
	NameEn            string `json:"nameEn"`
	NameFa            string `json:"nameFa"`
	Note              string `json:"note"`
	CreatedAt         int64  `json:"createdAt"`
	ExpiresAt         int64  `json:"expiresAt,omitempty"`
	Expired           bool   `json:"expired"`
	Relay             bool   `json:"relay,omitempty"`
}

type container struct {
	meta
	mode      int
	salt      []byte
	memKiB    uint32
	iters     uint32
	parallel  uint8
	cfgNonce  []byte
	cfgCipher []byte
	deflated  bool
}

func gcmOpen(key, nonce, aad, ct []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return g.Open(nil, nonce, ct, aad)
}

func gcmSeal(key, nonce, aad, pt []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return g.Seal(nil, nonce, pt, aad), nil
}

type reader struct {
	b   []byte
	off int
}

func (r *reader) take(n int) ([]byte, error) {
	if n < 0 || r.off+n > len(r.b) {
		return nil, errTamper
	}
	v := r.b[r.off : r.off+n]
	r.off += n
	return v, nil
}
func (r *reader) u8() (int, error) {
	v, err := r.take(1)
	if err != nil {
		return 0, err
	}
	return int(v[0]), nil
}
func (r *reader) u16() (int, error) {
	v, err := r.take(2)
	if err != nil {
		return 0, err
	}
	return int(binary.BigEndian.Uint16(v)), nil
}
func (r *reader) u32() (uint32, error) {
	v, err := r.take(4)
	if err != nil {
		return 0, err
	}
	return binary.BigEndian.Uint32(v), nil
}
func (r *reader) i64() (int64, error) {
	v, err := r.take(8)
	if err != nil {
		return 0, err
	}
	return int64(binary.BigEndian.Uint64(v)), nil
}
func (r *reader) str() (string, error) {
	n, err := r.u16()
	if err != nil {
		return "", err
	}
	v, err := r.take(n)
	if err != nil {
		return "", err
	}
	return string(v), nil
}

func parseContainer(data []byte) (*container, error) {
	if len(data) < 5 {
		return nil, errTamper
	}
	magic := string(data[:4])
	if magic != "NRG1" && magic != "ZSX1" {
		return nil, errTamper
	}
	version := data[4]
	if version == 1 {
		return nil, errLegacy
	}
	if version != 2 && version != 3 {
		return nil, errVersion
	}
	if len(data) < 33 {
		return nil, errTamper
	}
	aad := append([]byte(magic), version)
	inner, err := gcmOpen(openKey(), data[5:17], aad, data[17:])
	if err != nil {
		return nil, errTamper
	}
	c := &container{}
	if version == 2 {
		var j struct {
			Mode      int    `json:"mode"`
			NameEn    string `json:"nameEn"`
			NameFa    string `json:"nameFa"`
			Note      string `json:"note"`
			CreatedAt int64  `json:"createdAt"`
			ExpiresAt *int64 `json:"expiresAt"`
			Kdf       *struct {
				Salt string `json:"salt"`
			} `json:"kdf"`
			CfgNonce  string `json:"cfgNonce"`
			CfgCipher string `json:"cfgCipher"`
		}
		if err := json.Unmarshal(inner, &j); err != nil {
			return nil, errTamper
		}
		c.mode = j.Mode
		c.NameEn, c.NameFa, c.Note, c.CreatedAt = j.NameEn, j.NameFa, j.Note, j.CreatedAt
		if j.ExpiresAt != nil {
			c.ExpiresAt = *j.ExpiresAt
		}
		c.memKiB, c.iters, c.parallel = 65536, 3, 1
		if j.Kdf != nil {
			if c.salt, err = base64.StdEncoding.DecodeString(j.Kdf.Salt); err != nil {
				return nil, errTamper
			}
		}
		if c.cfgNonce, err = base64.StdEncoding.DecodeString(j.CfgNonce); err != nil {
			return nil, errTamper
		}
		if c.cfgCipher, err = base64.StdEncoding.DecodeString(j.CfgCipher); err != nil {
			return nil, errTamper
		}
	} else {
		r := &reader{b: inner}
		if c.mode, err = r.u8(); err != nil {
			return nil, err
		}
		if c.mode != 0 && c.mode != 1 {
			return nil, errTamper
		}
		flags, err := r.u8()
		if err != nil {
			return nil, err
		}
		c.deflated = flags&0x04 != 0
		c.DeviceBound = flags&0x08 != 0
		if c.CreatedAt, err = r.i64(); err != nil {
			return nil, err
		}
		if flags&0x01 != 0 {
			if c.ExpiresAt, err = r.i64(); err != nil {
				return nil, err
			}
		}
		if c.NameEn, err = r.str(); err != nil {
			return nil, err
		}
		if flags&0x02 != 0 {
			c.NameFa = c.NameEn
		} else if c.NameFa, err = r.str(); err != nil {
			return nil, err
		}
		if c.Note, err = r.str(); err != nil {
			return nil, err
		}
		if c.mode == 1 {
			if c.salt, err = r.take(16); err != nil {
				return nil, err
			}
			if c.memKiB, err = r.u32(); err != nil {
				return nil, err
			}
			it, err := r.u8()
			if err != nil {
				return nil, err
			}
			c.iters = uint32(it)
			pa, err := r.u8()
			if err != nil {
				return nil, err
			}
			c.parallel = uint8(pa)
			if c.memKiB < 8192 || c.memKiB > 262144 || c.iters < 1 || c.iters > 10 || c.parallel < 1 || c.parallel > 4 {
				return nil, errTamper
			}
		}
		if c.cfgNonce, err = r.take(12); err != nil {
			return nil, err
		}
		c.cfgCipher = inner[r.off:]
	}
	if len(c.cfgCipher) < 16 || len(c.cfgNonce) != 12 {
		return nil, errTamper
	}
	c.PasswordProtected = c.mode == 1
	c.Expired = c.ExpiresAt > 0 && time.Now().UnixMilli() > c.ExpiresAt
	return c, nil
}

func (c *container) open(password string) ([]byte, error) {
	if c.Expired {
		return nil, errExpired
	}
	var key []byte
	if c.mode == 1 {
		if password == "" {
			return nil, errPassReq
		}
		key = argon2.IDKey([]byte(password), c.salt, c.iters, c.memKiB, c.parallel, 32)
	} else {
		key = openKey()
	}
	plain, err := gcmOpen(key, c.cfgNonce, []byte("zsx-cfg-v1"), c.cfgCipher)
	if err != nil {
		if c.mode == 1 {
			return nil, errWrongPass
		}
		return nil, errTamper
	}
	if c.deflated {
		zr, err := zlib.NewReader(bytes.NewReader(plain))
		if err != nil {
			return nil, errTamper
		}
		out, err := io.ReadAll(io.LimitReader(zr, 8<<20+1))
		zr.Close()
		if err != nil || len(out) > 8<<20 {
			return nil, errTamper
		}
		plain = out
	}
	if !utf8.Valid(plain) {
		return nil, errTamper
	}
	return plain, nil
}

// seal mode-0 reseal (like app: password removed, deviceBound cleared,
// name/note/expiry preserved)
func sealOpen(payload []byte, m meta) ([]byte, error) {
	var inner bytes.Buffer
	flags := byte(0x02) // nameFa == nameEn stored once via nameEn field below
	// keep both names separately when different
	if m.NameFa != m.NameEn {
		flags = 0
	}
	if m.ExpiresAt > 0 {
		flags |= 0x01
	}
	deflated := false
	body := payload
	var buf bytes.Buffer
	zw, _ := zlib.NewWriterLevel(&buf, zlib.BestCompression)
	zw.Write(payload)
	zw.Close()
	if buf.Len() < len(payload) {
		body = buf.Bytes()
		deflated = true
		flags |= 0x04
	}
	inner.WriteByte(0)
	inner.WriteByte(flags)
	var tmp [8]byte
	created := m.CreatedAt
	if created == 0 {
		created = time.Now().UnixMilli()
	}
	binary.BigEndian.PutUint64(tmp[:], uint64(created))
	inner.Write(tmp[:])
	if m.ExpiresAt > 0 {
		binary.BigEndian.PutUint64(tmp[:], uint64(m.ExpiresAt))
		inner.Write(tmp[:])
	}
	writeStr := func(s string) {
		b := []byte(s)
		if len(b) > 65535 {
			b = b[:65535]
		}
		var l [2]byte
		binary.BigEndian.PutUint16(l[:], uint16(len(b)))
		inner.Write(l[:])
		inner.Write(b)
	}
	writeStr(m.NameEn)
	if flags&0x02 == 0 {
		writeStr(m.NameFa)
	}
	writeStr(m.Note)
	nonce := make([]byte, 12)
	rand.Read(nonce)
	ct, err := gcmSeal(openKey(), nonce, []byte("zsx-cfg-v1"), body)
	if err != nil {
		return nil, err
	}
	inner.Write(nonce)
	inner.Write(ct)
	_ = deflated
	outerNonce := make([]byte, 12)
	rand.Read(outerNonce)
	outer, err := gcmSeal(openKey(), outerNonce, append([]byte("NRG1"), 3), inner.Bytes())
	if err != nil {
		return nil, err
	}
	out := append([]byte("NRG1"), 3)
	out = append(out, outerNonce...)
	out = append(out, outer...)
	return out, nil
}

var relayRe = regexp.MustCompile(`(?i)(?:nrg|zsx)://r\.([A-Za-z0-9_-]{6,64})@([A-Za-z0-9.-]+(?::[0-9]{1,5})?)`)
var linkRe = regexp.MustCompile(`(?i)(nrg|zsx)://([A-Za-z0-9+/=_.@:-]+)`)
var keyRe = regexp.MustCompile(`(?i)(?:کلید|user key|secret key|password|key)[^\n:：=]{0,40}[:：=]\s*([A-Za-z0-9_-]+)`)
var ngKeyRe = regexp.MustCompile(`\b(NG-[A-Za-z0-9_-]+)\b`)

func extractLink(text string) string {
	if m := relayRe.FindString(text); m != "" {
		return strings.TrimRight(m, ".:")
	}
	// wrapped link: only link alphabet + whitespace
	trimmed := strings.Map(func(r rune) rune {
		if r == ' ' || r == '\n' || r == '\r' || r == '\t' || r == '‎' || r == '‏' || r == '​' {
			return -1
		}
		return r
	}, text)
	if linkRe.MatchString(trimmed) && linkRe.FindString(trimmed) == trimmed {
		return strings.TrimRight(trimmed, ".:")
	}
	if m := linkRe.FindString(text); m != "" {
		return strings.TrimRight(m, ".:")
	}
	return ""
}

func extractKey(text string) string {
	if m := keyRe.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	if m := ngKeyRe.FindStringSubmatch(text); m != nil {
		return m[1]
	}
	return ""
}

func decodeLink(input string) ([]byte, error) {
	s := strings.Map(func(r rune) rune {
		if r == ' ' || r == '\n' || r == '\r' || r == '\t' || r == '‎' || r == '‏' || r == '​' {
			return -1
		}
		return r
	}, input)
	if i := strings.Index(s, "://"); i >= 1 && i <= 8 {
		s = s[i+3:]
	}
	for _, p := range [][2]string{{"%2B", "+"}, {"%2F", "/"}, {"%3D", "="}, {"%2b", "+"}, {"%2f", "/"}, {"%3d", "="}} {
		s = strings.ReplaceAll(s, p[0], p[1])
	}
	end := len(s)
	for i, r := range s {
		if !(r >= 'A' && r <= 'Z' || r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '+' || r == '/' || r == '_' || r == '-' || r == '=') {
			end = i
			break
		}
	}
	s = strings.TrimRight(s[:end], "=")
	s = strings.NewReplacer("-", "+", "_", "/").Replace(s)
	if len(s) < 16 {
		return nil, errTamper
	}
	if len(s)%4 == 1 {
		return nil, errTamper
	}
	for len(s)%4 != 0 {
		s += "="
	}
	return base64.StdEncoding.DecodeString(s)
}

func validHost(host string) bool {
	if len(host) > 253 || !strings.Contains(host, ".") {
		return false
	}
	h := host
	if i := strings.LastIndex(host, ":"); i >= 0 {
		h = host[:i]
		if _, err := strconv.Atoi(host[i+1:]); err != nil {
			return false
		}
	}
	if strings.HasPrefix(h, ".") || strings.HasSuffix(h, ".") || h == "localhost" ||
		strings.HasSuffix(h, ".local") || strings.HasSuffix(h, ".internal") {
		return false
	}
	parts := strings.Split(h, ".")
	if len(parts) == 4 {
		allNum := true
		for _, p := range parts {
			if _, err := strconv.Atoi(p); err != nil {
				allNum = false
			}
		}
		if allNum {
			return false
		}
	}
	return regexp.MustCompile(`^[A-Za-z0-9.-]+$`).MatchString(h)
}

func relayDownload(id, host, key, deviceID string) ([]byte, error) {
	if !validHost(host) {
		return nil, errTamper
	}
	client := &http.Client{Timeout: 30 * time.Second}
	var resp *http.Response
	var err error
	if key != "" {
		h := sha256.Sum256([]byte("nrg-claim:" + strings.TrimSpace(key)))
		proof := base64.RawURLEncoding.EncodeToString(h[:])
		body, _ := json.Marshal(map[string]string{"proof": proof, "device": deviceID})
		req, _ := http.NewRequest("POST", "https://"+host+"/claim/"+id, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("User-Agent", "NarcicGetway")
		resp, err = client.Do(req)
	} else {
		req, _ := http.NewRequest("GET", "https://"+host+"/get/"+id, nil)
		req.Header.Set("User-Agent", "NarcicGetway")
		resp, err = client.Do(req)
	}
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
	case resp.StatusCode == 401:
		return nil, errRelayKey
	case resp.StatusCode == 403:
		return nil, errWrongPass
	case resp.StatusCode == 404:
		return nil, errRelay404
	case resp.StatusCode == 409:
		return nil, errRelay409
	default:
		return nil, fmt.Errorf("relay http %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 6000001))
	if err != nil || len(data) > 6000000 {
		return nil, errTamper
	}
	return decodeLink(string(data))
}

func deviceID(path string) string {
	if b, err := os.ReadFile(path); err == nil {
		if s := strings.TrimSpace(string(b)); len(s) >= 8 {
			return s
		}
	}
	raw := make([]byte, 12)
	rand.Read(raw)
	id := base64.RawURLEncoding.EncodeToString(raw)
	os.MkdirAll(dirOf(path), 0700)
	os.WriteFile(path, []byte(id+"\n"), 0600)
	return id
}

func dirOf(p string) string {
	if i := strings.LastIndex(p, "/"); i > 0 {
		return p[:i]
	}
	return "."
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, err.Error())
	os.Exit(1)
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: narcic-nrg peek|open|seal-test ...")
		os.Exit(2)
	}
	switch os.Args[1] {
	case "peek", "open":
		// args: peek <textfile>
		//       open <textfile> <keyfile|-> <deviceidfile> <payload-out> <reseal-out>
		text, err := os.ReadFile(os.Args[2])
		if err != nil {
			fail(err)
		}
		link := extractLink(string(text))
		if link == "" {
			fail(errTamper)
		}
		key := extractKey(string(text))
		devPath := "/etc/narcic/profiles/nrg-device-id"
		if os.Args[1] == "open" && len(os.Args) > 4 {
			devPath = os.Args[4]
		}
		var data []byte
		if m := relayRe.FindStringSubmatch(link); m != nil {
			host := strings.TrimRight(m[2], ".")
			if os.Args[1] == "peek" {
				out, _ := json.Marshal(meta{Relay: true, PasswordProtected: true})
				fmt.Println(string(out))
				return
			}
			k := key
			if len(os.Args) > 3 && os.Args[3] != "-" {
				if kb, err := os.ReadFile(os.Args[3]); err == nil && strings.TrimSpace(string(kb)) != "" {
					k = strings.TrimSpace(string(kb))
				}
			}
			data, err = relayDownload(m[1], host, k, deviceID(devPath))
			if err != nil {
				fail(err)
			}
			key = k
		} else {
			data, err = decodeLink(link)
			if err != nil {
				fail(errTamper)
			}
		}
		c, err := parseContainer(data)
		if err != nil {
			fail(err)
		}
		if os.Args[1] == "peek" {
			out, _ := json.Marshal(c.meta)
			fmt.Println(string(out))
			return
		}
		// open
		if len(os.Args) > 3 && os.Args[3] != "-" {
			if kb, err := os.ReadFile(os.Args[3]); err == nil && strings.TrimSpace(string(kb)) != "" {
				key = strings.TrimSpace(string(kb))
			}
		}
		key = strings.TrimSpace(key)
		dev := deviceID(devPath)
		var trials []string
		if c.DeviceBound {
			if key != "" {
				trials = []string{key, key + "\x00" + dev, dev}
			} else {
				trials = []string{dev}
			}
		} else if key != "" {
			trials = []string{key}
		} else {
			trials = []string{""}
		}
		var payload []byte
		var lastErr error
		for _, t := range trials {
			payload, lastErr = c.open(t)
			if lastErr == nil {
				break
			}
			if errors.Is(lastErr, errExpired) || errors.Is(lastErr, errPassReq) {
				break
			}
		}
		if lastErr != nil {
			fail(lastErr)
		}
		if len(os.Args) > 5 {
			if err := os.WriteFile(os.Args[5], payload, 0600); err != nil {
				fail(err)
			}
		}
		if len(os.Args) > 6 {
			resealed, err := sealOpen(payload, c.meta)
			if err != nil {
				fail(err)
			}
			if err := os.WriteFile(os.Args[6], resealed, 0600); err != nil {
				fail(err)
			}
		}
		out, _ := json.Marshal(c.meta)
		fmt.Println(string(out))
	case "seal-test":
		// seal-test <payloadfile> <password|-> <devicebound 0/1> <expiresAtMs> <name> <outlinkfile>
		payload, err := os.ReadFile(os.Args[2])
		if err != nil {
			fail(err)
		}
		password := os.Args[3]
		devBound := os.Args[4] == "1"
		exp, _ := strconv.ParseInt(os.Args[5], 10, 64)
		name := os.Args[6]
		blob, err := sealWithPassword(payload, password, devBound, exp, name)
		if err != nil {
			fail(err)
		}
		link := "nrg://" + base64.RawURLEncoding.EncodeToString(blob)
		if err := os.WriteFile(os.Args[7], []byte(link+"\n"), 0600); err != nil {
			fail(err)
		}
		h := sha256.Sum256(blob)
		fmt.Println(hex.EncodeToString(h[:8]))
	default:
		fmt.Fprintln(os.Stderr, "unknown command")
		os.Exit(2)
	}
}

func sealWithPassword(payload []byte, password string, devBound bool, expiresAt int64, name string) ([]byte, error) {
	if password == "-" || password == "" {
		return sealOpen(payload, meta{NameEn: name, NameFa: name, ExpiresAt: expiresAt})
	}
	var inner bytes.Buffer
	flags := byte(0x02)
	if expiresAt > 0 {
		flags |= 0x01
	}
	if devBound {
		flags |= 0x08
	}
	body := payload
	var buf bytes.Buffer
	zw, _ := zlib.NewWriterLevel(&buf, zlib.BestCompression)
	zw.Write(payload)
	zw.Close()
	if buf.Len() < len(payload) {
		body = buf.Bytes()
		flags |= 0x04
	}
	inner.WriteByte(1)
	inner.WriteByte(flags)
	var tmp [8]byte
	binary.BigEndian.PutUint64(tmp[:], uint64(time.Now().UnixMilli()))
	inner.Write(tmp[:])
	if expiresAt > 0 {
		binary.BigEndian.PutUint64(tmp[:], uint64(expiresAt))
		inner.Write(tmp[:])
	}
	b := []byte(name)
	var l [2]byte
	binary.BigEndian.PutUint16(l[:], uint16(len(b)))
	inner.Write(l[:])
	inner.Write(b)
	inner.Write([]byte{0, 0}) // empty note
	salt := make([]byte, 16)
	rand.Read(salt)
	inner.Write(salt)
	var m4 [4]byte
	binary.BigEndian.PutUint32(m4[:], 65536)
	inner.Write(m4[:])
	inner.WriteByte(3)
	inner.WriteByte(1)
	key := argon2.IDKey([]byte(password), salt, 3, 65536, 1, 32)
	nonce := make([]byte, 12)
	rand.Read(nonce)
	ct, err := gcmSeal(key, nonce, []byte("zsx-cfg-v1"), body)
	if err != nil {
		return nil, err
	}
	inner.Write(nonce)
	inner.Write(ct)
	outerNonce := make([]byte, 12)
	rand.Read(outerNonce)
	outer, err := gcmSeal(openKey(), outerNonce, append([]byte("NRG1"), 3), inner.Bytes())
	if err != nil {
		return nil, err
	}
	out := append([]byte("NRG1"), 3)
	out = append(out, outerNonce...)
	out = append(out, outer...)
	return out, nil
}
