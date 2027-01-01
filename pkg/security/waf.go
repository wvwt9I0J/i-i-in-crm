package security

import (
	"net/http"
	"net/url"
	"strings"
)

// WAFBlockHook records blocked intrusion probes (e.g. into audit_logs).
type WAFBlockHook func(r *http.Request, rule, detail string)

var blockedPathPrefixes = []string{
	"/.env",
	"/.git",
	"/.svn",
	"/.hg",
	"/wp-admin",
	"/wp-login",
	"/wp-content",
	"/phpmyadmin",
	"/pma",
	"/xmlrpc.php",
	"/actuator",
	"/etc/passwd",
	"/proc/self",
	"/cgi-bin",
}

var blockedQuerySignatures = []string{
	"union select",
	"union all select",
	"information_schema",
	"pg_sleep(",
	"sleep(",
	"benchmark(",
	"waitfor delay",
	"xp_cmdshell",
	"' or '1'='1",
	"\" or \"1\"=\"1",
	"1=1--",
	"<script",
	"javascript:",
	"onerror=",
	"onload=",
	"${jndi:",
}

var blockedScannerAgents = []string{
	"sqlmap",
	"nikto",
	"acunetix",
	"nessus",
	"masscan",
	"zgrab",
	"gobuster",
	"dirbuster",
	"wpscan",
	"nuclei",
	"havij",
	"metasploit",
	"commix",
	"hydra",
}

// WAFMiddleware provides application-layer defense-in-depth inspection before routing.
func WAFMiddleware(mutationLimiter *RateLimiter, onBlock WAFBlockHook, next http.Handler) http.Handler {
	block := func(w http.ResponseWriter, r *http.Request, status int, rule, detail string) {
		if onBlock != nil {
			onBlock(r, rule, detail)
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(`{"error":"Güvenlik duvarı (WAF): şüpheli istek engellendi"}`))
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// 1. Strict HTTP Method Allowlist
		switch r.Method {
		case http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodOptions, http.MethodHead:
		default:
			block(w, r, http.StatusMethodNotAllowed, "method_blocked", r.Method)
			return
		}

		// 2. Max URL & Query length limits (DoS / buffer abuse protection)
		if len(r.URL.Path) > 2048 || len(r.URL.RawQuery) > 2048 || len(r.RequestURI) > 4096 {
			block(w, r, http.StatusRequestURITooLong, "uri_too_long", "oversized_url")
			return
		}

		// 3. Block reverse-proxy routing override headers (header spoofing)
		if r.Header.Get("X-Original-URL") != "" || r.Header.Get("X-Rewrite-URL") != "" {
			block(w, r, http.StatusForbidden, "header_spoof", "rewrite_header")
			return
		}

		// 4. Block offensive vulnerability scanner User-Agents
		ua := strings.ToLower(r.Header.Get("User-Agent"))
		for _, sig := range blockedScannerAgents {
			if strings.Contains(ua, sig) {
				block(w, r, http.StatusForbidden, "scanner_ua", sig)
				return
			}
		}

		// 5. Inspect decoded path & query for traversal, null bytes, exploit probes, SQLi/XSS
		rawTarget := r.URL.Path
		if r.URL.RawQuery != "" {
			rawTarget += "?" + r.URL.RawQuery
		}
		decoded, err := url.QueryUnescape(rawTarget)
		if err != nil {
			decoded = rawTarget
		}
		lowerRaw := strings.ToLower(rawTarget)
		lowerDec := strings.ToLower(decoded)

		if strings.Contains(lowerRaw, "%00") || strings.ContainsRune(decoded, '\x00') {
			block(w, r, http.StatusBadRequest, "null_byte", "null_byte_in_url")
			return
		}
		if strings.Contains(lowerDec, "../") || strings.Contains(lowerDec, "..\\") || strings.Contains(lowerRaw, "%2e%2e") {
			block(w, r, http.StatusForbidden, "path_traversal", r.URL.Path)
			return
		}
		lowerPath := strings.ToLower(r.URL.Path)
		for _, pref := range blockedPathPrefixes {
			if strings.HasPrefix(lowerPath, pref) || strings.Contains(lowerPath, pref) {
				block(w, r, http.StatusForbidden, "exploit_probe", pref)
				return
			}
		}
		// Inspect query string (and path) for SQLi / XSS / Log4Shell probe patterns
		for _, sig := range blockedQuerySignatures {
			if strings.Contains(lowerDec, sig) {
				block(w, r, http.StatusForbidden, "injection_probe", sig)
				return
			}
		}

		// 6. Stricter write/mutation rate limiting per IP
		if mutationLimiter != nil && (r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodDelete) {
			if r.URL.Path != "/api/auth/login" && !mutationLimiter.Allow("mut:"+ClientIP(r)) {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.Header().Set("Retry-After", "60")
				w.WriteHeader(http.StatusTooManyRequests)
				_, _ = w.Write([]byte(`{"error":"Çok fazla yazma işlemi gönderildi. Lütfen kısa süre bekleyin."}`))
				return
			}
		}

		next.ServeHTTP(w, r)
	})
}