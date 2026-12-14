package probe

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

func TestBoundedRegularFiles(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "regular")
	if err := os.WriteFile(path, []byte("1234"), 0600); err != nil {
		t.Fatal(err)
	}
	if data, err := File(path, 4); err != nil || string(data) != "1234" {
		t.Fatalf("data=%q err=%v", data, err)
	}
	if _, err := File(path, 3); err == nil {
		t.Fatal("accepted oversized file")
	}
	fifo := filepath.Join(dir, "fifo")
	if err := syscall.Mkfifo(fifo, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := File(fifo, 5); err == nil {
		t.Fatal("accepted FIFO")
	}
}

func TestDisplay(t *testing.T) {
	for _, input := range []string{"line\nbreak", "escape\x1b[0m", "direction\u202e", "\xff"} {
		if Display(input) != nil {
			t.Fatalf("accepted %q", input)
		}
	}
	if got := Display(" Fedora Linux  "); got == nil || *got != "Fedora Linux" {
		t.Fatalf("unexpected result %v", got)
	}
}
