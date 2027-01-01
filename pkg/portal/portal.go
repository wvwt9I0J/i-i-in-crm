package portal

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"

	"bdy-crm/pkg/config"
	"bdy-crm/pkg/models"
	"bdy-crm/pkg/store"
)

const (
	portalCacheMaxTotal = 20 * 1024 * 1024 // 20 MB warm in-memory ZIP cache per instance
	portalCacheMaxEntry = 5 * 1024 * 1024  // cache entries up to 5 MB for <1ms repeat opens
)

var bufPool = sync.Pool{
	New: func() any {
		b := make([]byte, 128*1024)
		return &b
	},
}

type cacheEntry struct {
	data     []byte
	cachedAt time.Time
}

type Engine struct {
	cfg        *config.Config
	store      store.Store
	http       *http.Client
	cacheMu    sync.RWMutex
	cache      map[string]cacheEntry
	cacheBytes int64
}

func New(cfg *config.Config, st store.Store) *Engine {
	tr := &http.Transport{
		MaxIdleConns:        16,
		MaxIdleConnsPerHost: 8,
		IdleConnTimeout:     60 * time.Second,
		DisableCompression:  true, // ZIP blobs are already compressed
	}
	return &Engine{
		cfg:   cfg,
		store: st,
		http:  &http.Client{Timeout: 30 * time.Second, Transport: tr},
		cache: make(map[string]cacheEntry),
	}
}

func (e *Engine) cacheGet(id string) ([]byte, bool) {
	e.cacheMu.RLock()
	ent, ok := e.cache[id]
	e.cacheMu.RUnlock()
	if !ok {
		return nil, false
	}
	return ent.data, true
}

func (e *Engine) cachePut(id string, data []byte) {
	sz := int64(len(data))
	if sz == 0 || sz > portalCacheMaxEntry {
		return
	}
	e.cacheMu.Lock()
	defer e.cacheMu.Unlock()
	if prev, ok := e.cache[id]; ok {
		e.cacheBytes -= int64(len(prev.data))
	}
	// Evict oldest entries if over cap
	for e.cacheBytes+sz > portalCacheMaxTotal && len(e.cache) > 0 {
		var oldestKey string
		var oldestTime time.Time
		for k, v := range e.cache {
			if oldestKey == "" || v.cachedAt.Before(oldestTime) {
				oldestKey = k
				oldestTime = v.cachedAt
			}
		}
		if oldestKey == "" {
			break
		}
		e.cacheBytes -= int64(len(e.cache[oldestKey].data))
		delete(e.cache, oldestKey)
	}
	e.cache[id] = cacheEntry{data: data, cachedAt: time.Now()}
	e.cacheBytes += sz
}

func (e *Engine) cacheDelete(id string) {
	e.cacheMu.Lock()
	if prev, ok := e.cache[id]; ok {
		e.cacheBytes -= int64(len(prev.data))
		delete(e.cache, id)
	}
	e.cacheMu.Unlock()
}

type IngestResult struct {
	ZipBytes         []byte
	OriginalSize     int64
	CompressedSize   int64
	CompressionRatio float64
	SHA256           string
}

func isPrecompressedName(name string) bool {
	l := strings.ToLower(name)
	for _, ext := range []string{".jpg", ".jpeg", ".webp", ".avif", ".mp4", ".webm", ".mp3", ".ogg", ".zip", ".gz"} {
		if strings.HasSuffix(l, ext) {
			return true
		}
	}
	return false
}

func (e *Engine) PrepareCompressed(raw []byte, originalName string, alreadyZipped bool) (*IngestResult, error) {
	if int64(len(raw)) == 0 {
		return nil, errors.New("boş dosya yüklenemez")
	}
	if int64(len(raw)) > e.cfg.PortalMaxUploadBytes {
		return nil, fmt.Errorf("yükleme limiti aşıldı (en fazla %d MB sıkıştırılmış paket)", e.cfg.PortalMaxUploadBytes/(1024*1024))
	}

	var zipBytes []byte
	var origSize int64
	var hashHex string

	if alreadyZipped && isZipSignature(raw) {
		zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		if err != nil || len(zr.File) == 0 {
			return nil, errors.New("geçersiz ZIP paketi")
		}
		rc, err := zr.File[0].Open()
		if err != nil {
			return nil, errors.New("ZIP içeriği açılamadı")
		}
		defer rc.Close()

		h := sha256.New()
		bufPtr := bufPool.Get().(*[]byte)
		n, err := io.CopyBuffer(h, io.LimitReader(rc, e.cfg.PortalMaxDecompBytes+1), *bufPtr)
		bufPool.Put(bufPtr)
		if err != nil {
			return nil, errors.New("ZIP bütünlük kontrolü başarısız")
		}
		if n > e.cfg.PortalMaxDecompBytes {
			return nil, errors.New("güvenlik duvarı: ZIP bombası tespit edildi")
		}
		zipBytes = raw
		origSize = n
		hashHex = hex.EncodeToString(h.Sum(nil))
	} else {
		origSize = int64(len(raw))
		h := sha256.Sum256(raw)
		hashHex = hex.EncodeToString(h[:])

		var buf bytes.Buffer
		buf.Grow(len(raw)/2 + 512)
		zw := zip.NewWriter(&buf)
		method := zip.Deflate
		if isPrecompressedName(originalName) {
			method = zip.Store
		} else {
			zw.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) {
				return flate.NewWriter(out, flate.BestSpeed)
			})
		}
		w, err := zw.CreateHeader(&zip.FileHeader{
			Name:     originalName,
			Method:   method,
			Modified: time.Now().UTC(),
		})
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(raw); err != nil {
			return nil, err
		}
		if err := zw.Close(); err != nil {
			return nil, err
		}
		zipBytes = buf.Bytes()
	}

	compSize := int64(len(zipBytes))
	ratio := 0.0
	if origSize > 0 {
		ratio = math.Round((1.0-(float64(compSize)/float64(origSize)))*1000) / 10
	}

	return &IngestResult{
		ZipBytes:         zipBytes,
		OriginalSize:     origSize,
		CompressedSize:   compSize,
		CompressionRatio: ratio,
		SHA256:           hashHex,
	}, nil
}

func (e *Engine) Persist(ctx context.Context, meta *models.PortalFile, zipBytes []byte) error {
	var err error
	if e.cfg.BlobToken != "" {
		if blobURL, bErr := e.uploadToVercelBlob(ctx, fmt.Sprintf("portal/%s.zip", meta.ID), zipBytes); bErr == nil && blobURL != "" {
			meta.StorageBackend = "blob"
			meta.StorageKey = blobURL
			err = e.store.CreatePortalFile(ctx, meta, nil)
			if err == nil {
				e.cachePut(meta.ID, zipBytes)
			}
			return err
		}
	}
	if e.store.BackendName() == "postgres" {
		meta.StorageBackend = "postgres"
		meta.StorageKey = meta.ID
		err = e.store.CreatePortalFile(ctx, meta, zipBytes)
	} else {
		meta.StorageBackend = "local"
		meta.StorageKey = meta.ID
		err = e.store.CreatePortalFile(ctx, meta, zipBytes)
	}
	if err == nil {
		e.cachePut(meta.ID, zipBytes)
	}
	return err
}

func (e *Engine) StreamDecompressed(ctx context.Context, w http.ResponseWriter, r *http.Request, meta *models.PortalFile, download bool) error {
	etag := `"` + meta.SHA256 + `"`
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}

	start := time.Now()
	cacheStatus := "HIT"
	zipBytes, hit := e.cacheGet(meta.ID)
	if !hit {
		cacheStatus = "MISS"
		var err error
		if meta.StorageBackend == "blob" {
			zipBytes, err = e.downloadFromVercelBlob(ctx, meta.StorageKey)
		} else {
			zipBytes, err = e.store.GetPortalFileBlob(ctx, meta.ID)
		}
		if err != nil || len(zipBytes) == 0 {
			return errors.New("portal dosyası bulunamadı")
		}
		e.cachePut(meta.ID, zipBytes)
	}

	zr, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil || len(zr.File) == 0 {
		return errors.New("portal arşivi bozuk")
	}
	rc, err := zr.File[0].Open()
	if err != nil {
		return err
	}
	defer rc.Close()

	mime := meta.MimeType
	if mime == "" {
		mime = "application/octet-stream"
	}
	disp := "attachment"
	if !download && isInlineSafeMIME(mime) {
		disp = "inline"
	}

	h := w.Header()
	h.Set("Content-Type", mime)
	h.Set("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disp, strings.ReplaceAll(meta.OriginalName, `"`, "")))
	h.Set("Content-Security-Policy", "sandbox")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "private, max-age=3600, must-revalidate")
	h.Set("ETag", etag)
	h.Set("X-Portal-Cache", cacheStatus)
	h.Set("X-Portal-Original-Bytes", fmt.Sprintf("%d", meta.OriginalSize))
	h.Set("X-Portal-Compressed-Bytes", fmt.Sprintf("%d", meta.CompressedSize))
	h.Set("X-Portal-Inflate-Ms", fmt.Sprintf("%d", time.Since(start).Milliseconds()))
	if meta.OriginalSize > 0 {
		h.Set("Content-Length", fmt.Sprintf("%d", meta.OriginalSize))
	}

	bufPtr := bufPool.Get().(*[]byte)
	defer bufPool.Put(bufPtr)
	flusher, canFlush := w.(http.Flusher)
	lr := io.LimitReader(rc, e.cfg.PortalMaxDecompBytes)
	buf := *bufPtr
	for {
		n, rErr := lr.Read(buf)
		if n > 0 {
			if _, wErr := w.Write(buf[:n]); wErr != nil {
				return wErr
			}
			if canFlush {
				flusher.Flush()
			}
		}
		if rErr == io.EOF {
			return nil
		}
		if rErr != nil {
			return rErr
		}
	}
}

func (e *Engine) DeleteExternal(ctx context.Context, meta *models.PortalFile) {
	e.cacheDelete(meta.ID)
	if meta.StorageBackend == "blob" && e.cfg.BlobToken != "" && meta.StorageKey != "" {
		body, _ := json.Marshal(map[string]any{"urls": []string{meta.StorageKey}})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://blob.vercel-storage.com/delete", bytes.NewReader(body))
		if err != nil {
			return
		}
		req.Header.Set("Authorization", "Bearer "+e.cfg.BlobToken)
		req.Header.Set("Content-Type", "application/json")
		resp, err := e.http.Do(req)
		if err == nil {
			_ = resp.Body.Close()
		}
	}
}

func (e *Engine) uploadToVercelBlob(ctx context.Context, pathname string, data []byte) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, "https://blob.vercel-storage.com/"+pathname, bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+e.cfg.BlobToken)
	req.Header.Set("Content-Type", "application/zip")
	req.Header.Set("x-content-type", "application/zip")
	req.Header.Set("x-api-version", "12")
	req.Header.Set("x-access", "private")
	req.Header.Set("x-vercel-blob-access", "private")
	resp, err := e.http.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return "", fmt.Errorf("vercel blob yükleme hatası (%d)", resp.StatusCode)
	}
	var out struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	return out.URL, nil
}

func (e *Engine) downloadFromVercelBlob(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+e.cfg.BlobToken)
	resp, err := e.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("vercel blob okuma hatası (%d)", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, e.cfg.PortalMaxUploadBytes+1024))
}

func isZipSignature(b []byte) bool {
	return len(b) >= 4 && b[0] == 0x50 && b[1] == 0x4B && (b[2] == 0x03 || b[2] == 0x05)
}

func isInlineSafeMIME(mime string) bool {
	m := strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	switch m {
	case "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/avif",
		"application/pdf", "video/mp4", "video/webm", "audio/mpeg", "audio/ogg", "text/plain":
		return true
	default:
		return false
	}
}