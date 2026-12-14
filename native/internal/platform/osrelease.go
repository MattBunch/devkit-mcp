package platform

import (
	"errors"
	"io/fs"
	"regexp"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/probe"
)

const osReleaseLimit = 64 << 10

var fieldName = regexp.MustCompile(`^[A-Z_][A-Z0-9_]*$`)

func readOSRelease(read probe.ReadFile) (map[string]string, string) {
	data, err := read("/etc/os-release", osReleaseLimit)
	if errors.Is(err, fs.ErrNotExist) {
		data, err = read("/usr/lib/os-release", osReleaseLimit)
	}
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return nil, "os_release_missing"
	case err != nil:
		return nil, "os_release_unreadable"
	}
	fields, malformed := parseOSRelease(string(data))
	if malformed || fields["ID"] == "" {
		return fields, "os_release_malformed"
	}
	return fields, ""
}

func parseOSRelease(data string) (map[string]string, bool) {
	fields := make(map[string]string)
	malformed := false
	for line := range strings.SplitSeq(data, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, raw, found := strings.Cut(line, "=")
		if !found || !fieldName.MatchString(key) {
			malformed = true
			continue
		}
		value, valid := releaseValue(raw)
		if !valid {
			malformed = true
			continue
		}
		fields[key] = value
	}
	return fields, malformed
}

func releaseValue(raw string) (string, bool) {
	if raw == "" {
		return "", true
	}
	switch raw[0] {
	case '\'':
		value, closed := strings.CutSuffix(raw[1:], "'")
		return value, closed && !strings.ContainsRune(value, '\'')
	case '"':
		value, closed := strings.CutSuffix(raw[1:], `"`)
		if !closed {
			return "", false
		}
		var out strings.Builder
		escaped := false
		for _, r := range value {
			switch {
			case escaped:
				if !strings.ContainsRune("\\\"`$", r) {
					out.WriteByte('\\')
				}
				out.WriteRune(r)
				escaped = false
			case r == '\\':
				escaped = true
			case r == '"':
				return "", false
			default:
				out.WriteRune(r)
			}
		}
		return out.String(), !escaped
	default:
		var out strings.Builder
		escaped := false
		for _, r := range raw {
			switch {
			case escaped:
				out.WriteRune(r)
				escaped = false
			case r == '\\':
				escaped = true
			case strings.ContainsRune(" \t\r\n'\"", r):
				return "", false
			default:
				out.WriteRune(r)
			}
		}
		return out.String(), !escaped
	}
}
