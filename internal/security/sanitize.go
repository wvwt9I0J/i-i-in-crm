package security

import (
	"path/filepath"
	"regexp"
	"strings"
)

var (
	reUsername = regexp.MustCompile(`^[A-Za-z0-9._-]{3,40}$`)
	reColKey   = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]{0,48}$`)
	reUUIDLike = regexp.MustCompile(`^[a-zA-Z0-9_-]{4,64}$`)
)

func ValidUsername(s string) bool {
	return reUsername.MatchString(strings.TrimSpace(s))
}

func ValidColumnKey(s string) bool {
	return reColKey.MatchString(s)
}

func ValidID(s string) bool {
	return reUUIDLike.MatchString(s)
}

func SanitizeFilename(name string) string {
	base := filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	base = strings.TrimSpace(base)
	base = strings.ReplaceAll(base, "..", "")
	if base == "" || base == "." || base == "/" {
		return "dosya"
	}
	if len(base) > 160 {
		ext := filepath.Ext(base)
		base = base[:160-len(ext)] + ext
	}
	return base
}

func CleanText(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	// Strip null bytes which can break Postgres text fields
	s = strings.ReplaceAll(s, "\x00", "")
	runes := []rune(s)
	if len(runes) > maxLen {
		return string(runes[:maxLen])
	}
	return s
}

func AllowedPortalMIME(mime string) bool {
	mime = strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	if mime == "" {
		return true
	}
	// Block active HTML/JS script execution payloads served directly
	blocked := []string{
		"text/html",
		"application/javascript",
		"text/javascript",
		"application/x-msdownload",
		"application/x-sh",
	}
	for _, b := range blocked {
		if mime == b {
			return false
		}
	}
	return true
}