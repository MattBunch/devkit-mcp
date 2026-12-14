package provision

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

const (
	commandTimeout = time.Minute
	outputLimit    = 1 << 20
	sudo           = "/usr/bin/sudo"
	rpm            = "/usr/bin/rpm"
)

var systemEnv = []string{"PATH=/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL=C", "LANG=C", "TERM=dumb"}

func trustedExecutable(path string) error {
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return err
	}
	if filepath.Dir(resolved) != "/usr/bin" && filepath.Dir(resolved) != "/usr/sbin" {
		return errors.New("unexpected system executable location")
	}
	return trustedFile(resolved)
}

func trustedFile(path string) error {
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Mode().Perm()&022 != 0 || info.Mode().Perm()&0111 == 0 ||
		info.Sys().(*syscall.Stat_t).Uid != 0 {
		return errors.New("system executable is not a trusted root-owned file")
	}
	return nil
}

type limitedBuffer struct {
	content  bytes.Buffer
	overflow bool
}

func (buffer *limitedBuffer) Write(data []byte) (int, error) {
	if len(data) > outputLimit-buffer.content.Len() {
		buffer.overflow = true
		return 0, errors.New("system command output exceeded its limit")
	}
	return buffer.content.Write(data)
}

func capture(path string, args []string) (string, int, error) {
	if err := trustedExecutable(path); err != nil {
		return "", -1, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), commandTimeout)
	defer cancel()
	var output limitedBuffer
	cmd := exec.CommandContext(ctx, path, args...)
	cmd.Dir, cmd.Env = "/", systemEnv
	cmd.Stdout, cmd.Stderr = &output, &output
	cmd.WaitDelay = time.Second
	err := cmd.Run()
	if ctx.Err() != nil {
		return "", -1, ctx.Err()
	}
	if output.overflow {
		return "", -1, errors.New("system command output exceeded its limit")
	}
	var status *exec.ExitError
	if errors.As(err, &status) {
		return output.content.String(), status.ExitCode(), nil
	}
	return output.content.String(), 0, err
}

func runInstall(tx Transaction, stdin io.Reader, stdout, stderr io.Writer) error {
	if err := trustedExecutable(sudo); err != nil {
		return err
	}
	if err := trustedExecutable(tx.manager); err != nil {
		return err
	}
	cmd := exec.Command(sudo, append([]string{"--", tx.manager}, tx.apply...)...)
	cmd.Dir, cmd.Env = "/", systemEnv
	cmd.Stdin, cmd.Stdout, cmd.Stderr = stdin, stdout, stderr
	// Both processes receive terminal SIGINT. Keep this process alive to
	// collect the manager status and finish the journal.
	interrupts := make(chan os.Signal, 1)
	signal.Notify(interrupts, os.Interrupt)
	defer signal.Stop(interrupts)
	return cmd.Run()
}

func Terminal(stream any) bool {
	file, ok := stream.(*os.File)
	if !ok {
		return false
	}
	var settings syscall.Termios
	_, _, err := syscall.Syscall(syscall.SYS_IOCTL, file.Fd(), syscall.TCGETS, uintptr(unsafe.Pointer(&settings)))
	return err == 0
}

func PackageInventory(probe inventory.Probe, target platform.Target) inventory.PackageInventory {
	if target.Distro != "fedora" {
		return probe.Packages(target)
	}
	architecture := target.Arch
	if architecture == "arm64" {
		architecture = "aarch64"
	}
	if architecture != "x86_64" && architecture != "aarch64" {
		return inventory.PackageInventory{}
	}
	output, code, err := capture(rpm, []string{"--noplugins", "-qa", "--qf", "%{NAME}\t%{VERSION}-%{RELEASE}\t%{ARCH}\n"})
	if err != nil || code != 0 {
		return inventory.PackageInventory{}
	}
	return parseRPM(output, architecture)
}

func parseRPM(output, architecture string) inventory.PackageInventory {
	snapshot := inventory.PackageInventory{Complete: true, Installed: map[string]string{}}
	for line := range strings.SplitSeq(strings.TrimSuffix(output, "\n"), "\n") {
		if line == "" {
			continue
		}
		fields := strings.Split(line, "\t")
		if len(fields) != 3 || fields[0] == "" || fields[1] == "" || fields[2] == "" {
			snapshot.Complete = false
			continue
		}
		name, version, arch := fields[0], fields[1], fields[2]
		if arch != architecture && arch != "noarch" {
			continue
		}
		if existing, found := snapshot.Installed[name]; found && existing != version {
			version = ""
		}
		snapshot.Installed[name] = version
	}
	return snapshot
}

func SystemToolAvailable(name string) bool {
	if !packageToken.MatchString(name) {
		return false
	}
	// Availability is evidence only. Stat follows distribution wrappers such
	// as /usr/bin/psql -> /usr/share/postgresql-common/pg_wrapper.
	// Commands we execute still go through trustedExecutable.
	return trustedFile("/usr/bin/"+name) == nil || trustedFile("/usr/sbin/"+name) == nil
}

var nodeVersion = regexp.MustCompile(`^v[0-9]+\.[0-9]+\.[0-9]+$`)

// SystemNodeVersion is an allowlisted version probe for the upgrade report.
func SystemNodeVersion() string {
	output, code, err := capture("/usr/bin/node", []string{"--version"})
	version := strings.TrimSpace(output)
	if err == nil && code == 0 && nodeVersion.MatchString(version) {
		return version
	}
	return ""
}
