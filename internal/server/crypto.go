package server

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"math/big"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/crypto/scrypt"
)

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

// HashToken returns the lowercase SHA-256 hex digest of a session token.
func HashToken(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

// ValidName checks that username has 2-16 unicode letters, numbers, '_' or '-'.
func ValidName(value string) bool {
	n := utf8.RuneCountInString(value)
	if n < 2 || n > 16 {
		return false
	}
	for _, r := range value {
		if !unicode.IsLetter(r) && !unicode.IsNumber(r) && r != '_' && r != '-' {
			return false
		}
	}
	return true
}

// ValidPassword checks that password has 8-128 characters.
func ValidPassword(value string) bool {
	n := utf8.RuneCountInString(value)
	return n >= 8 && n <= 128
}

var AvatarPresets = []string{
	"preset:coral-cat",
	"preset:sky-fox",
	"preset:emerald-frog",
	"preset:amber-shiba",
	"preset:violet-owl",
	"preset:rose-bunny",
	"preset:cyan-penguin",
	"preset:crimson-dragon",
	"preset:lime-robot",
	"preset:indigo-astro",
	"preset:orchid-ghost",
	"preset:slate-miner",
}

const maxCustomAvatarDataURLLen = 140000
const maxCustomAvatarBytes = 100 * 1024

// DefaultAvatarForSeed deterministically selects a built-in default preset avatar for a user seed.
func DefaultAvatarForSeed(seed string) string {
	s := strings.TrimSpace(seed)
	if s == "" {
		return AvatarPresets[0]
	}
	sum := sha256.Sum256([]byte("mines-avatar:" + strings.ToLower(s)))
	idx := binary.BigEndian.Uint32(sum[:4]) % uint32(len(AvatarPresets))
	return AvatarPresets[idx]
}

// IsPresetAvatar checks whether v is one of the built-in avatar preset keys.
func IsPresetAvatar(v string) bool {
	for _, p := range AvatarPresets {
		if p == v {
			return true
		}
	}
	return false
}

// NormalizeAvatar returns v if valid, otherwise falls back to a deterministic default avatar.
func NormalizeAvatar(v, seed string) string {
	v = strings.TrimSpace(v)
	if ValidAvatar(v) {
		return v
	}
	return DefaultAvatarForSeed(seed)
}

// ValidAvatar checks whether v is an allowed preset avatar or a safe, size-bounded PNG/JPEG/WebP data URL.
func ValidAvatar(v string) bool {
	v = strings.TrimSpace(v)
	if v == "" {
		return false
	}
	if IsPresetAvatar(v) {
		return true
	}
	if len(v) > maxCustomAvatarDataURLLen {
		return false
	}
	var expectedKind string
	var payload string
	switch {
	case strings.HasPrefix(v, "data:image/png;base64,"):
		expectedKind = "png"
		payload = strings.TrimPrefix(v, "data:image/png;base64,")
	case strings.HasPrefix(v, "data:image/jpeg;base64,"):
		expectedKind = "jpeg"
		payload = strings.TrimPrefix(v, "data:image/jpeg;base64,")
	case strings.HasPrefix(v, "data:image/webp;base64,"):
		expectedKind = "webp"
		payload = strings.TrimPrefix(v, "data:image/webp;base64,")
	default:
		return false
	}
	if payload == "" {
		return false
	}
	decoded, err := base64.StdEncoding.DecodeString(payload)
	if err != nil || len(decoded) < 12 || len(decoded) > maxCustomAvatarBytes {
		return false
	}
	switch expectedKind {
	case "png":
		return bytes.HasPrefix(decoded, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a})
	case "jpeg":
		return len(decoded) >= 3 && decoded[0] == 0xff && decoded[1] == 0xd8 && decoded[2] == 0xff
	case "webp":
		return len(decoded) >= 12 && string(decoded[0:4]) == "RIFF" && string(decoded[8:12]) == "WEBP"
	default:
		return false
	}
}

// SanitizeNickname validates and normalizes an optional display nickname (0-20 runes).
func SanitizeNickname(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "", true
	}
	if utf8.RuneCountInString(s) > 20 {
		return "", false
	}
	for _, r := range s {
		if r < 0x20 || r == 0x7f {
			return "", false
		}
	}
	return s, true
}

// SanitizeBio validates and normalizes an optional personal bio (0-80 runes).
func SanitizeBio(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "", true
	}
	var b strings.Builder
	b.Grow(len(s))
	prevSpace := false
	for _, r := range s {
		if r == '\r' || r == '\n' || r == '\t' {
			if !prevSpace {
				b.WriteByte(' ')
				prevSpace = true
			}
			continue
		}
		if r < 0x20 || r == 0x7f {
			return "", false
		}
		prevSpace = false
		b.WriteRune(r)
	}
	cleaned := strings.TrimSpace(b.String())
	if utf8.RuneCountInString(cleaned) > 80 {
		return "", false
	}
	return cleaned, true
}

// PasswordRecord hashes a password using Node.js crypto.scrypt default parameters
// (N=16384, r=8, p=1, keyLen=64) with a 32-char hex salt string for 100% legacy DB compatibility.
func PasswordRecord(password string) (salt string, derivedHex string, err error) {
	salt, err = RandomHex(16)
	if err != nil {
		return "", "", err
	}
	dk, err := scrypt.Key([]byte(password), []byte(salt), 16384, 8, 1, 64)
	if err != nil {
		return "", "", err
	}
	return salt, hex.EncodeToString(dk), nil
}

// VerifyPassword verifies a plaintext password against a stored hex salt & hex derived key.
func VerifyPassword(password, salt, storedHex string) bool {
	if salt == "" {
		salt = "dummy-salt"
	}
	dk, err := scrypt.Key([]byte(password), []byte(salt), 16384, 8, 1, 64)
	if err != nil {
		return false
	}
	stored, err := hex.DecodeString(storedHex)
	if err != nil || len(stored) != len(dk) {
		return false
	}
	return subtle.ConstantTimeCompare(dk, stored) == 1
}

// RandomHex returns n random bytes encoded as 2*n lowercase hex characters.
func RandomHex(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

// RandomCode generates a cryptographically random string of length n using codeAlphabet.
func RandomCode(n int) (string, error) {
	out := make([]byte, n)
	max := big.NewInt(int64(len(codeAlphabet)))
	for i := range out {
		v, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", err
		}
		out[i] = codeAlphabet[v.Int64()]
	}
	return string(out), nil
}

func cryptoRandInt(max int) int {
	if max <= 1 {
		return 0
	}
	v, err := rand.Int(rand.Reader, big.NewInt(int64(max)))
	if err != nil {
		return 0
	}
	return int(v.Int64())
}
