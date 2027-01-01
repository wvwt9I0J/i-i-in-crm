package security

import (
	"errors"

	"golang.org/x/crypto/bcrypt"
)

const bcryptCost = 12

// Pre-computed valid cost-12 bcrypt hash used when a username does not exist
// so response latency stays constant and prevents timing-based username enumeration.
var dummyBcryptHash = []byte("$2a$12$8u4u3O9R0fQ6gP4sJ2mA7.W9u9s8hZ0K1tF5lN3pR6vX2yC8eG1qS")

func HashPassword(plain string) (string, error) {
	if len(plain) < 6 {
		return "", errors.New("şifre en az 6 karakter olmalıdır")
	}
	if len([]byte(plain)) > 72 {
		return "", errors.New("şifre en fazla 72 byte olabilir")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(plain), bcryptCost)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

func VerifyPassword(hash, plain string) bool {
	if hash == "" || plain == "" {
		_ = bcrypt.CompareHashAndPassword(dummyBcryptHash, []byte("timing-shield-dummy"))
		return false
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(plain)) == nil
}

func DummyVerify(plain string) {
	_ = bcrypt.CompareHashAndPassword(dummyBcryptHash, []byte(plain))
}