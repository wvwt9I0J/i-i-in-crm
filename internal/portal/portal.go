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

	"bdy-crm/internal/config"
	"bdy-crm/internal/models"
	"bdy-crm/internal/store"
)

var bufPool = sync.Pool{
	New: func() any {
		b := make([]byte, 32*1024)
		return &b
	},
}

type Engine struct {
	cfg   *config.Config
	store store.Store
	http  *http.Client
}

func New(cfg *config.Config, st store.Store) *Engine {
	return &Engine{
		cfg:   cfg,
		store: st,
		http:  &http.Client{Timeout: 30 * time.Second},
	}
}

type IngestResult struct {
	ZipBytes         []byte
	OriginalSize     int64
	CompressedSize   int64
	CompressionRatio float64
	SHA256           string
}

func (e *Engine) PrepareCompressed(raw []byte, originalName string, alreadyZipped bool) (*IngestResult, error) {
	if int64(len(raw)) == 0 {
		return nil, errors.New("boÅŸ dosya yÃ¼klenemez")
	}
	if int64(len(raw)) > e.cfg.PortalMaxUploadBytes {
		return nil, fmt.Errorf("yÃ¼kleme limiti aÅŸÄ±ldÄ± (en fazla %d MB sÄ±kÄ±ÅŸtÄ±rÄ±lmÄ±ÅŸ paket)", e.cfg.PortalMaxUploadBytes/(1024*1024))
	}

	var zipBytes []byte
	var origSize int64
	var hashHex string

	if alreadyZipped && isZipSignature(raw) {
		zr, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		if err != nil || len(zr.File) == 0 {
			return nil, errors.New("geÃ§ersiz ZIP paketi")
		}
		rc, err := zr.File[0].Open()
		if err != nil {
			return nil, errors.New("ZIP iÃ§eriÄŸi aÃ§Ä±lamadÄ±")
		}
		defer rc.Close()

		h := sha256.New()
		n, err := io.Copy(h, io.LimitReader(rc, e.cfg.PortalMaxDecompBytes+1))
		if err != nil {
			return nil, errors.New("ZIP bÃ¼tÃ¼nlÃ¼k kontrolÃ¼ baÅŸarÄ±sÄ±z")
		}
		if n > e.cfg.PortalMaxDecompBytes {
			return nil, errors.New("gÃ¼venlik duvarÄ±: ZIP bombasÄ± tespit edildi")
		}
		zipBytes = raw
		origSize = n
		hashHex = hex.EncodeToString(h.Sum(nil))
	} else {
		origSize = int64(len(raw))
		h := sha256.Sum256(raw)
		hashHex = hex.EncodeToString(h[:])

		var buf bytes.Buffer
		zw := zip.NewWriter(&buf)
		zw.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) {
			return flate.NewWriter(out, flate.BestSpeed)
		})
		w, err := zw.CreateHeader(&zip.FileHeader{
			Name:     originalName,
			Method:   zip.Deflate,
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
	if e.cfg.BlobToken != "" {
		if blobURL, err := e.uploadToVercelBlob(ctx, fmt.Sprintf("portal/%s.zip", meta.ID), zipBytes); err == nil && blobURL != "" {
			meta.StorageBackend = "blob"
			meta.StorageKey = blobURL
			return e.store.CreatePortalFile(ctx, meta, nil)
		}
	}
	if e.store.BackendName() == "postgres" {
		meta.StorageBackend = "postgres"
		meta.StorageKey = meta.ID
		return e.store.CreatePortalFile(ctx, meta, zipBytes)
	}
	meta.StorageBackend = "local"
	meta.StorageKey = meta.ID
	return e.store.CreatePortalFile(ctx, meta, zipBytes)
}

func (e *Engine) StreamDecompressed(ctx context.Context, w http.ResponseWriter, r *http.Request, meta *models.PortalFile, download bool) error {
	etag := `"` + meta.SHA256 + `"`
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}

	start := time.Now()
	var zipBytes []byte
	var err error
	if meta.StorageBackend == "blob" {
		zipBytes, err = e.downloadFromVercelBlob(ctx, meta.StorageKey)
	} else {
		zipBytes, err = e.store.GetPortalFileBlob(ctx, meta.ID)
	}
	if err != nil || len(zipBytes) == 0 {
		return errors.New("portal dosyasÄ± bulunamadÄ±")
	}

	zr, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil || len(zr.File) == 0 {
		return errors.New("portal arÅŸivi bozuk")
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
	h.Set("Cache-Control", "private, max-age=3600")
	h.Set("ETag", etag)
	h.Set("X-Portal-Original-Bytes", fmt.Sprintf("%d", meta.OriginalSize))
	h.Set("X-Portal-Compressed-Bytes", fmt.Sprintf("%d", meta.CompressedSize))
	h.Set("X-Portal-Inflate-Ms", fmt.Sprintf("%d", time.Since(start).Milliseconds()))
	if meta.OriginalSize > 0 {
		h.Set("Content-Length", fmt.Sprintf("%d", meta.OriginalSize))
	}

	bufPtr := bufPool.Get().(*[]byte)
	defer bufPool.Put(bufPtr)
	_, err = io.CopyBuffer(w, io.LimitReader(rc, e.cfg.PortalMaxDecompBytes), *bufPtr)
	return err
}

func (e *Engine) DeleteExternal(ctx context.Context, meta *models.PortalFile) {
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
		return "", fmt.Errorf("vercel blob yÃ¼kleme hatasÄ± (%d)", resp.StatusCode)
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
		return nil, fmt.Errorf("vercel blob okuma hatasÄ± (%d)", resp.StatusCode)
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