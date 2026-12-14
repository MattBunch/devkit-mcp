package provision

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"reflect"
	"slices"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

type Verification struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

type Report struct {
	SchemaVersion int            `json:"schemaVersion"`
	Status        string         `json:"status"`
	Changes       []Change       `json:"changes"`
	Checks        []Verification `json:"checks"`
}

type Runtime struct {
	Capture       func(string, []string) (string, int, error)
	Install       func(Transaction, io.Reader, io.Writer, io.Writer) error
	Journal       func(func(func(Entry) error) error) error
	Terminal      bool
	UID           int
	EUID          int
	SudoAvailable func() bool
	Executable    func(string) bool
}

func System(input io.Reader, stderr io.Writer, uid, euid int) Runtime {
	return Runtime{
		Capture: capture, Install: runInstall, Terminal: Terminal(input) && Terminal(stderr),
		UID: uid, EUID: euid, SudoAvailable: func() bool { return trustedExecutable(sudo) == nil },
		Executable: SystemToolAvailable,
		Journal: func(run func(func(Entry) error) error) error {
			home, err := os.UserHomeDir()
			if err != nil {
				return err
			}
			return withJournal(home, uid, run)
		},
	}
}

func Verify(plan resolver.Plan, executable func(string) bool) []Verification {
	checks := make([]Verification, 0, len(plan.Items))
	for _, item := range plan.Items {
		status := item.State
		switch {
		case item.Reason != nil:
			status = "blocked"
		case item.Strategy == "manual":
			status = "manual"
		case item.State == "satisfied":
			status = "verified"
			if item.Executable != nil && !executable(*item.Executable) {
				status = "missing"
			}
		}
		checks = append(checks, Verification{item.ID, status})
	}
	return checks
}

func (runtime Runtime) Apply(plan resolver.Plan, refresh func() (resolver.Plan, error), dryRun bool,
	stdin io.Reader, stdout, stderr io.Writer) (Report, error) {
	report := Report{SchemaVersion: 1, Changes: []Change{}, Checks: []Verification{}}
	tx, err := transaction(plan)
	if err != nil {
		return report, err
	}
	if len(tx.names) == 0 {
		report.Status = "unchanged"
		return report, nil
	}
	if !dryRun && (!runtime.Terminal || runtime.UID == 0 || runtime.EUID == 0 || runtime.UID != runtime.EUID) {
		return report, errors.New("Apply needs a normal user and an interactive terminal. Run apply --dry-run to preview.")
	}
	if !dryRun && !runtime.SudoAvailable() {
		return report, errors.New("A trusted system sudo executable is required to apply changes.")
	}
	preview := func(tx Transaction) ([]Change, error) {
		text, code, err := runtime.Capture(tx.manager, tx.preview)
		if err != nil {
			return nil, errors.New("Could not read the native transaction preview. Check the local manager and cache.")
		}
		return parsePreview(tx.manager, code, text, tx.names)
	}
	changes, err := preview(tx)
	if err != nil {
		return report, err
	}
	report.Changes = changes
	if dryRun {
		report.Status = "preview"
		return report, nil
	}
	fmt.Fprintln(stderr, "Reviewed transaction proposes these new packages:")
	for _, change := range changes {
		fmt.Fprintf(stderr, "  %s %s (%s)\n", change.Package, change.Version, change.Source)
	}
	input := bufio.NewReaderSize(stdin, 128)
	if !approve(input, stderr, "Install these packages?") || !approve(input, stderr, "Authorize administrator access for this transaction?") {
		report.Status = "declined"
		return report, nil
	}
	err = runtime.Journal(func(appendEntry func(Entry) error) error {
		fresh, err := refresh()
		if err != nil || !reflect.DeepEqual(plan, fresh) {
			return errors.New("Target facts changed. Generate and approve a new plan.")
		}
		rechecked, err := preview(tx)
		if err != nil || !slices.Equal(changes, rechecked) {
			return errors.New("The package manager transaction changed. Generate and approve a new plan.")
		}
		if err = appendEntry(Entry{State: "started", Operations: plan.Operations}); err != nil {
			return err
		}
		installed := runtime.Install(tx, stdin, stdout, stderr)
		after, inspected := refresh()
		if inspected == nil {
			report.Checks = Verify(after, runtime.Executable)
		}
		complete := installed == nil && inspected == nil
		for _, action := range plan.Operations {
			complete = complete && slices.Contains(report.Checks, Verification{action.ID, "verified"})
		}
		report.Status = "completed"
		if !complete {
			report.Status = "interrupted"
		}
		if err = appendEntry(Entry{State: report.Status, Checks: report.Checks}); err != nil {
			return err
		}
		if !complete {
			return errors.New("Installation is incomplete. Inspect ~/.devkit/install-report.jsonl and the package manager, then replan.")
		}
		return nil
	})
	return report, err
}

func approve(input *bufio.Reader, output io.Writer, question string) bool {
	fmt.Fprintf(output, "%s Type yes to approve: ", question)
	answer, err := input.ReadSlice('\n')
	return err == nil && strings.TrimRight(string(answer), "\r\n") == "yes"
}
