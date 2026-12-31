package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"testing"
)

// People download a fixed address and check it with the file beside it, so
// both have to be the bundle just published. Only that bundle is kept: the
// one before it is overwritten, not stored under another name.
func TestPublishBundle(t *testing.T) {
	m := newMemStore()
	file := filepath.Join(t.TempDir(), "onctl-offline-x86_64.tar")
	for _, body := range []string{"first", "second"} {
		if err := os.WriteFile(file, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := newPublisher(m).publishBundle(context.Background(), file)
		if err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256([]byte(body))
		sha := hex.EncodeToString(sum[:])
		if got != sha {
			t.Errorf("published sha %s, want %s", got, sha)
		}
		for key, want := range map[string]string{
			"offline/latest/onctl-offline-x86_64.tar":        body,
			"offline/latest/onctl-offline-x86_64.tar.sha256": sha + "  onctl-offline-x86_64.tar\n",
		} {
			if string(m.objects[key]) != want {
				t.Errorf("%s holds %q, want %q", key, m.objects[key], want)
			}
		}
	}
	if len(m.objects) != 2 {
		t.Errorf("the bucket holds %d objects, want the bundle and its checksum only: %v", len(m.objects), m.puts)
	}
}

type failingTarPut struct{ *memStore }

func (f failingTarPut) Put(ctx context.Context, key string, body io.ReadSeeker, size int64, contentType string, meta map[string]string) error {
	if filepath.Ext(key) == ".tar" {
		return errors.New("no")
	}
	return f.memStore.Put(ctx, key, body, size, contentType, meta)
}

// A checksum that doesn't match the download reads as tampering, so it must
// not move when the bundle didn't.
func TestPublishBundleKeepsTheChecksumWhenItFails(t *testing.T) {
	m := newMemStore()
	file := filepath.Join(t.TempDir(), "b.tar")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := newPublisher(failingTarPut{m}).publishBundle(context.Background(), file); err == nil {
		t.Fatal("no error")
	}
	if _, ok := m.objects["offline/latest/b.tar.sha256"]; ok {
		t.Error("the checksum was written for a bundle that wasn't")
	}
}
