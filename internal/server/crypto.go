package server

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"math/big"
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
