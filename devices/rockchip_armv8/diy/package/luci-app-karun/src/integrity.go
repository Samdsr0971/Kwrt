package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Karun identity lock: this engine is Karun by Samdsr0971. If the binary
// is renamed or the embedded identity is tampered with, it refuses to run.
const karunIdentity = "Karun (کارون) engine by Samdsr0971 — private, do not rename"

// sha256 of karunIdentity, verified at startup.
const karunIdentityHash = "006bbe808ad4e13c950d31d5d9147c42079bc619d436473231d6fbeb187b47e4"

func verifyIdentity() error {
	sum := sha256.Sum256([]byte(karunIdentity))
	if hex.EncodeToString(sum[:]) != karunIdentityHash {
		return fmt.Errorf("karun: identity check failed (tampered build), refusing to start")
	}
	exe, err := os.Executable()
	if err != nil {
		return nil // cannot check; do not break normal installs
	}
	base := strings.ToLower(filepath.Base(exe))
	// Allow karun, karun.exe, karun-<version> style names only.
	name := strings.TrimSuffix(base, ".exe")
	if name != "karun" && !strings.HasPrefix(name, "karun-") && !strings.HasPrefix(name, "karun_") {
		return fmt.Errorf("karun: binary renamed to %q — Karun only runs under its own name, refusing to start", base)
	}
	// Config, if present under a foreign name, is not ours: only
	// /etc/karun.json (or explicit -config) is read, never renamed copies.
	return nil
}
