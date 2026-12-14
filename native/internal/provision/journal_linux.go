package provision

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"time"

	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

type Entry struct {
	State      string               `json:"state"`
	At         string               `json:"at"`
	Operations []resolver.Operation `json:"operations,omitempty"`
	Checks     []Verification       `json:"checks,omitempty"`
}

func withJournal(home string, uid int, run func(func(Entry) error) error) error {
	if !filepath.IsAbs(home) {
		return errors.New("A local absolute home directory is required for the private DevKit journal.")
	}
	path := filepath.Join(home, ".devkit")
	if err := os.Mkdir(path, 0700); err != nil && !errors.Is(err, os.ErrExist) {
		return err
	}
	dir, err := syscall.Open(path, syscall.O_RDONLY|syscall.O_DIRECTORY|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0)
	if err != nil {
		return errors.New("DevKit state directory must be a private directory with no symlink.")
	}
	defer syscall.Close(dir)
	var info syscall.Stat_t
	if err := syscall.Fstat(dir, &info); err != nil || info.Uid != uint32(uid) || info.Mode&0777 != 0700 {
		return errors.New("DevKit state directory must be privately owned with mode 0700.")
	}
	lock, err := syscall.Openat(dir, "apply.lock", syscall.O_WRONLY|syscall.O_CREAT|syscall.O_EXCL|syscall.O_NOFOLLOW|syscall.O_CLOEXEC, 0600)
	if err != nil {
		return errors.New("Could not acquire the DevKit apply lock. Check for an active transaction before recovering a stale lock.")
	}
	defer syscall.Close(lock)
	defer syscall.Unlinkat(dir, "apply.lock")
	fd, err := syscall.Openat(dir, "install-report.jsonl", syscall.O_WRONLY|syscall.O_CREAT|syscall.O_APPEND|syscall.O_NOFOLLOW|syscall.O_NONBLOCK|syscall.O_CLOEXEC, 0600)
	if err != nil {
		return errors.New("DevKit report must be a private regular file.")
	}
	file := os.NewFile(uintptr(fd), "install-report.jsonl")
	defer file.Close()
	if err := syscall.Fstat(fd, &info); err != nil || info.Mode&syscall.S_IFMT != syscall.S_IFREG ||
		info.Uid != uint32(uid) || info.Nlink != 1 || info.Mode&0777 != 0600 {
		return errors.New("DevKit report must be a private, singly linked regular file with mode 0600.")
	}
	if err := syscall.Fsync(dir); err != nil {
		return err
	}
	return run(func(entry Entry) error {
		entry.At = time.Now().UTC().Format(time.RFC3339Nano)
		if err := json.NewEncoder(file).Encode(entry); err != nil {
			return err
		}
		return file.Sync()
	})
}
