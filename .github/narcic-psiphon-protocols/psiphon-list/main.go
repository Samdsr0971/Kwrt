// narcic-psiphon-list: router port of NarcicGateway PsiphonServerList.kt
// (Valid source, Samdsr0971/NarcicGateway main:
// app/src/main/java/dev/valid7996/narcicgeteway/core/PsiphonServerList.kt).
//
// Usage: narcic-psiphon-list <psiphon_servers.dat> <workDir>
// Prints the entries file path on stdout. Behaviour exactly like
// PsiphonServerList.entriesFile/unpack:
//   - dat is zlib-compressed JSON {data, signingPublicKeyDigest, signature}
//   - digest must be SHA-256 of the signing-key TEXT as written (ASCII),
//     not of the key bytes
//   - RSA PKCS#1 v1.5 + SHA-256 signature over the entry text must verify
//     with Psiphon's public key (same SIGNING_KEY as the Kotlin source)
//   - empty entry list is rejected; a list that fails any check is never
//     handed to the core: the previously unpacked healthy entries stay
//   - unpacked once per version of the dat (stamp = size:mtime), written
//     to a temp file and renamed into place
// Exit 0 with path printed when usable entries exist (fresh or kept);
// exit 1 with the reason on stderr when there are none.
package main

import (
	"bytes"
	"compress/zlib"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// SIGNING_KEY verbatim from PsiphonServerList.kt.
const signingKey = "MIICIDANBgkqhkiG9w0BAQEFAAOCAg0AMIICCAKCAgEAt7Ls+/39r+T6zNW7GiVpJfzq/xvL9SBH" +
	"5rIFnk0RXYEYavax3WS6HOD35eTAqn8AniOwiH+DOkvgSKF2caqk/y1dfq47Pdymtwzp9ikpB1C5" +
	"OfAysXzBiwVJlCdajBKvBZDerV1cMvRzCKvKwRmvDmHgphQQ7WfXIGbRbmmk6opMBh3roE42Kcot" +
	"LFtqp0RRwLtcBRNtCdsrVsjiI1Lqz/lH+T61sGjSjQ3CHMuZYSQJZo/KrvzgQXpkaCTdbObxHqb6" +
	"/+i1qaVOfEsvjoiyzTxJADvSytVtcTjijhPEV6XskJVHE1Zgl+7rATr/pDQkw6DPCNBS1+Y6fy7G" +
	"stZALQXwEDN/qhQI9kWkHijT8ns+i1vGg00Mk/6J75arLhqcodWsdeG/M/moWgqQAnlZAGVtJI1O" +
	"geF5fsPpXu4kctOfuZlGjVZXQNW34aOzm8r8S0eVZitPlbhcPiR4gT/aSMz/wd8lZlzZYsje/Jr8" +
	"u/YtlwjjreZrGRmG8KMOzukV3lLmMppXFMvl4bxv6YFEmIuTsOhbLTwFgh7KYNjodLj/LsqRVfwz" +
	"31PgWQFTEPICV7GCvgVlPRxnofqKSjgTWI4mxDhBpVcATvaoBl1L/6WLbFvBsoAUBItWwctO2xal" +
	"KxF5szhGm8lccoc5MZr8kfE0uxMgsxz4er68iCID+rsCAQM="

const (
	entriesFile = "psiphon-servers.txt"
	sourceMark  = "psiphon-servers.source"
)

type pkg struct {
	Data                   string `json:"data"`
	SigningPublicKeyDigest string `json:"signingPublicKeyDigest"`
	Signature              string `json:"signature"`
}

// unpack mirrors PsiphonServerList.unpack: throws (error) when the packed
// list is not Psiphon's signed package.
func unpack(packed []byte) (string, error) {
	zr, err := zlib.NewReader(bytes.NewReader(packed))
	if err != nil {
		return "", fmt.Errorf("the list is not compressed the way Psiphon writes it")
	}
	raw, err := io.ReadAll(zr)
	zr.Close()
	if err != nil {
		return "", fmt.Errorf("the list is not compressed the way Psiphon writes it")
	}
	var p pkg
	if err := json.Unmarshal(raw, &p); err != nil {
		return "", fmt.Errorf("the list is not the package Psiphon writes")
	}
	if p.Data == "" {
		return "", fmt.Errorf("the list carries no entries")
	}
	if p.SigningPublicKeyDigest == "" {
		return "", fmt.Errorf("the list names no key")
	}
	if p.Signature == "" {
		return "", fmt.Errorf("the list is not signed")
	}
	expected := sha256.Sum256([]byte(signingKey))
	digest, err := base64.StdEncoding.DecodeString(p.SigningPublicKeyDigest)
	if err != nil {
		return "", fmt.Errorf("the list is not encoded the way Psiphon writes it")
	}
	if !bytes.Equal(digest, expected[:]) {
		return "", fmt.Errorf("the list is signed with another key")
	}
	der, err := base64.StdEncoding.DecodeString(signingKey)
	if err != nil {
		return "", fmt.Errorf("the signature of the list cannot be checked")
	}
	pubAny, err := x509.ParsePKIXPublicKey(der)
	if err != nil {
		return "", fmt.Errorf("the signature of the list cannot be checked")
	}
	pub, ok := pubAny.(*rsa.PublicKey)
	if !ok {
		return "", fmt.Errorf("the signature of the list cannot be checked")
	}
	sig, err := base64.StdEncoding.DecodeString(p.Signature)
	if err != nil {
		return "", fmt.Errorf("the list is not encoded the way Psiphon writes it")
	}
	h := sha256.Sum256([]byte(p.Data))
	if err := rsa.VerifyPKCS1v15(pub, crypto.SHA256, h[:], sig); err != nil {
		return "", fmt.Errorf("the signature of the list does not check out")
	}
	nonBlank := false
	for _, line := range strings.Split(p.Data, "\n") {
		if strings.TrimSpace(line) != "" {
			nonBlank = true
			break
		}
	}
	if !nonBlank {
		return "", fmt.Errorf("the list is empty")
	}
	return p.Data, nil
}

func main() {
	if len(os.Args) != 3 {
		fmt.Fprintln(os.Stderr, "usage: narcic-psiphon-list <psiphon_servers.dat> <workDir>")
		os.Exit(2)
	}
	datPath, workDir := os.Args[1], os.Args[2]
	entries := filepath.Join(workDir, entriesFile)
	mark := filepath.Join(workDir, sourceMark)

	info, statErr := os.Stat(datPath)
	packed, readErr := os.ReadFile(datPath)
	if statErr != nil || readErr != nil {
		// entriesFile(): no readable list -> entries kept from before, if any.
		if _, err := os.Stat(entries); err == nil {
			fmt.Println(entries)
			return
		}
		fmt.Fprintln(os.Stderr, "no Psiphon server list and no entries kept from before")
		os.Exit(1)
	}
	stamp := fmt.Sprintf("%d:%d", info.Size(), info.ModTime().Unix())
	if _, err := os.Stat(entries); err == nil {
		if b, err := os.ReadFile(mark); err == nil && string(b) == stamp {
			fmt.Println(entries)
			return
		}
	}
	if err := os.MkdirAll(workDir, 0o755); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	text, err := unpack(packed)
	if err != nil {
		// onProblem + entries kept from before stay; corrupt list never
		// reaches the core.
		fmt.Fprintf(os.Stderr, "the Psiphon server list is not usable (%s); the entries kept from before stay\n", err)
		if _, serr := os.Stat(entries); serr == nil {
			fmt.Println(entries)
			return
		}
		os.Exit(1)
	}
	fresh := fmt.Sprintf("%s.%d.new", entries, os.Getpid())
	if err := os.WriteFile(fresh, []byte(text), 0o644); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.Rename(fresh, entries); err != nil {
		os.Remove(entries)
		if err := os.Rename(fresh, entries); err != nil {
			fmt.Fprintln(os.Stderr, "could not put "+entriesFile+" in place")
			os.Exit(1)
		}
	}
	_ = os.WriteFile(mark, []byte(stamp), 0o644)
	fmt.Println(entries)
}
