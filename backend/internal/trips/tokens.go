package trips

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"fmt"
)

// tokenBytes is the capability token size: 256 bits from the OS CSPRNG (docs/security.md 3.1).
const tokenBytes = 32

// encodedTokenLen is the base64url (no padding) length of a token.
var encodedTokenLen = base64.RawURLEncoding.EncodedLen(tokenBytes)

// newToken returns a fresh token for the client and its SHA-256 hash for storage.
func newToken() (token string, hash []byte, err error) {
	buf := make([]byte, tokenBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", nil, fmt.Errorf("read random token: %w", err)
	}
	token = base64.RawURLEncoding.EncodeToString(buf)
	return token, hashToken(token), nil
}

// hashToken is the stored form of a token. Tokens carry 256 bits of entropy, so an unsalted
// fast hash is enough: there is nothing to brute-force.
func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// wellFormedToken rejects anything that is not exactly a base64url 32-byte token before it
// reaches a hash or a database lookup.
func wellFormedToken(token string) bool {
	if len(token) != encodedTokenLen {
		return false
	}
	_, err := base64.RawURLEncoding.DecodeString(token)
	return err == nil
}

// tokenMatches compares a presented token with a stored hash in constant time.
func tokenMatches(token string, storedHash []byte) bool {
	return subtle.ConstantTimeCompare(hashToken(token), storedHash) == 1
}

// newTripID returns a random version 4 UUID string.
func newTripID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("read random id: %w", err)
	}
	b[6] = (b[6] & 0x0f) | 0x40 // version 4
	b[8] = (b[8] & 0x3f) | 0x80 // RFC 4122 variant
	h := hex.EncodeToString(b)
	return h[0:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:32], nil
}

// validTripID accepts only the canonical lowercase UUID form we issue, so a malformed path
// value never reaches the database (where it would be a type error, not a clean 404).
func validTripID(id string) bool {
	if len(id) != 36 {
		return false
	}
	for i, c := range id {
		switch i {
		case 8, 13, 18, 23:
			if c != '-' {
				return false
			}
		default:
			if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f') {
				return false
			}
		}
	}
	return true
}
