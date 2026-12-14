// Package probe reads the small, allowlisted set of files used by doctor.
package probe

import (
	"errors"
	"io"
	"os"
	"strings"
	"syscall"
	"unicode"
	"unicode/utf8"
)

var ErrLimit = errors.New("file exceeds inspection limit")

type ReadFile func(path string, limit int64) ([]byte, error)

func File(path string, limit int64) ([]byte, error) {
	input, err := os.OpenFile(path, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return nil, err
	}
	defer input.Close()
	info, err := input.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("expected a regular file")
	}
	data, err := io.ReadAll(io.LimitReader(input, limit+1))
	if int64(len(data)) > limit {
		return nil, ErrLimit
	}
	return data, err
}

// Display limits values obtained from the host before rendering them.
func Display(value string) *string {
	value = strings.TrimSpace(value)
	if value == "" || utf8.RuneCountInString(value) > 256 || !utf8.ValidString(value) {
		return nil
	}
	for _, r := range value {
		if !unicode.IsPrint(r) {
			return nil
		}
	}
	return &value
}
