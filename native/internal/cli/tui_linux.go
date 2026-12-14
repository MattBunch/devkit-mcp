package cli

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"slices"
	"strconv"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/provision"
	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

const pageSize = 8

type dashboard struct {
	data                 catalogue.Data
	selection            manifest.Selection
	observed             inventory.Report
	packages             inventory.PackageInventory
	view, filter, notice string
	page, reviewPage     int
	previewOnly          bool
}

func (a App) runTUI(opts planningOptions, data catalogue.Data, selection manifest.Selection, exported *manifest.Manifest, stdout, stderr io.Writer) int {
	if !provision.Terminal(a.Input) || !provision.Terminal(stdout) || !provision.Terminal(stderr) {
		return usageError(stderr, "tui requires an interactive terminal. Use plan --json for automation.")
	}
	ui := dashboard{data: data, selection: selection, view: "overview", previewOnly: opts.dryRun,
		observed: a.Inventory.Inspect(data, selection.Platform.Distro, false),
		packages: a.Inventory.Packages(selection.Platform)}
	// Preserve cooked terminal mode so signals and manager prompts work normally.
	// On handoff the original manifest still constrains the target even after edits.
	action := func(command string, s manifest.Selection) int {
		dry := command == "preview"
		if dry {
			command = "apply"
		}
		return a.runProvision(command, planningOptions{dryRun: dry}, data, s, exported, stdout, stderr)
	}
	return ui.session(a.Input, stdout, stderr, os.Getenv("TERM") != "" && os.Getenv("TERM") != "dumb", action)
}

func (ui *dashboard) session(input io.Reader, out, diag io.Writer, redraw bool, action func(string, manifest.Selection) int) int {
	reader := bufio.NewReader(input)
	for {
		plan := resolver.Resolve(ui.data, ui.selection, ui.packages)
		frame := ui.render(plan)
		if redraw {
			frame = "\x1b[H\x1b[2J" + frame
		}
		if _, err := io.WriteString(out, frame); err != nil {
			return writeError(diag)
		}
		line, err := reader.ReadSlice('\n')
		if err == io.EOF {
			return exitOK
		}
		if err != nil {
			fmt.Fprintln(diag, "devkit: cannot read terminal input.")
			return exitFailure
		}
		ui.notice = ""
		switch cmd := strings.TrimSpace(string(line)); cmd {
		case "q", "quit":
			return exitOK
		case "verify", "preview", "apply":
			if ui.view != "plan" {
				ui.notice = "Open the plan first with r."
				continue
			}
			if cmd != "verify" && plan.Compatibility != "eligible" {
				ui.notice = "Installation is unavailable for this target."
				continue
			}
			if cmd == "apply" && ui.previewOnly {
				ui.notice = "Installation disabled in this session."
				continue
			}
			if cmd == "apply" {
				// Return directly to the normal CLI and its two independent approvals.
				return action(cmd, ui.selection)
			}
			code := action(cmd, ui.selection)
			if _, err := fmt.Fprintf(out, "\n%s finished (exit %d). Press Enter to return. ", cmd, code); err != nil {
				return writeError(diag)
			}
			if _, err := reader.ReadSlice('\n'); err != nil {
				return code
			}
		default:
			ui.navigate(cmd, plan)
		}
	}
}

func (ui *dashboard) matches() []catalogue.Tool {
	var result []catalogue.Tool
	for _, t := range ui.data.Tools {
		if strings.Contains(strings.ToLower(strings.Join([]string{t.ID, t.Name, t.Category, t.Description, t.Executable, t.Packages[ui.selection.Platform.Distro]}, " ")), ui.filter) {
			result = append(result, t)
		}
	}
	return result
}

func (ui *dashboard) rows() []catalogue.Tool {
	tools := ui.matches()
	start := min(ui.page*pageSize, len(tools))
	return tools[start:min(start+pageSize, len(tools))]
}

func (ui *dashboard) navigate(cmd string, plan resolver.Plan) {
	switch cmd {
	case "o":
		ui.view = "overview"
	case "p":
		ui.view = "profiles"
	case "s":
		ui.view = "packages"
	case "r":
		ui.view, ui.reviewPage = "plan", 0
	case "":
		return
	default:
		if ui.view == "plan" && (cmd == "n" || cmd == "b") {
			if cmd == "n" && (ui.reviewPage+1)*pageSize < len(reviewRows(plan)) {
				ui.reviewPage++
			} else if cmd == "b" {
				ui.reviewPage = max(0, ui.reviewPage-1)
			}
			return
		}
		if ui.view == "profiles" {
			i, err := strconv.Atoi(cmd)
			if err == nil && i > 0 && i <= len(ui.data.ProfileIDs) {
				ui.selection = manifest.Selection{Profile: ui.data.ProfileIDs[i-1], Platform: ui.selection.Platform}
				ui.filter, ui.page, ui.view = "", 0, "packages"
				return
			}
		}
		if ui.view == "packages" {
			switch {
			case strings.HasPrefix(cmd, "/"):
				ui.filter, ui.page = strings.ToLower(strings.TrimSpace(cmd[1:])), 0
				return
			case cmd == "n":
				if (ui.page+1)*pageSize < len(ui.matches()) {
					ui.page++
				}
				return
			case cmd == "b":
				ui.page = max(0, ui.page-1)
				return
			}
			detail := strings.HasPrefix(cmd, "?")
			i, err := strconv.Atoi(strings.TrimPrefix(cmd, "?"))
			rows := ui.rows()
			if err == nil && i > 0 && i <= len(rows) {
				tool := rows[i-1]
				if detail {
					ui.notice = details(tool, ui.selection.Platform.Distro)
				} else {
					ui.toggle(tool.ID, plan)
				}
				return
			}
		}
		ui.notice = "Choose one of the commands shown below."
	}
}

func (ui *dashboard) toggle(id string, plan resolver.Plan) {
	selected := slices.ContainsFunc(plan.Items, func(item resolver.Item) bool { return item.ID == id })
	drop := func(ids []string) []string {
		return slices.DeleteFunc(slices.Clone(ids), func(other string) bool { return other == id })
	}
	s := &ui.selection
	s.Include, s.Exclude = drop(s.Include), drop(s.Exclude)
	if selected {
		s.Exclude = append(s.Exclude, id)
	} else if !slices.Contains(ui.data.Profiles[s.Profile].Packages, id) {
		s.Include = append(s.Include, id)
	}
}

func details(t catalogue.Tool, distro string) string {
	list := func(ids []string) string {
		if len(ids) == 0 {
			return "none"
		}
		return strings.Join(ids, ", ")
	}
	name := t.Packages[distro]
	if name == "" {
		name = "manual"
	}
	return fmt.Sprintf("%s  /  %s\n  %s\n  Requires  %s\n  Optional  %s\n  Conflicts %s", t.ID, name, t.Description, list(t.Dependencies), list(t.OptionalDependencies), list(t.Conflicts))
}

func (ui *dashboard) render(plan resolver.Plan) string {
	var out strings.Builder
	target := plan.Platform
	fmt.Fprintf(&out, "DEVKIT NATIVE   /   %s   /   %s %s   %s\n", strings.ToUpper(ui.view), target.Distro, target.Version, target.Arch)
	fmt.Fprintf(&out, "Profile  %-12s  %d selected   %s", plan.Profile, len(plan.Items), plan.Compatibility)
	if ui.previewOnly {
		out.WriteString("   DRY RUN")
	}
	out.WriteString("\n──────────────────────────────────────────────────────────────────────\n")
	switch ui.view {
	case "overview":
		var managers []string
		for _, m := range ui.observed.PackageManagers {
			if m.Availability == "present" {
				managers = append(managers, m.ID)
			}
		}
		if len(managers) == 0 {
			managers = []string{"none detected"}
		}
		found := 0
		for _, t := range ui.observed.Tools {
			if t.Availability == "present" {
				found++
			}
		}
		fmt.Fprintf(&out, "\n  WSL       %-10s   Desktop   %-10s   systemd   %s\n", target.WSL, target.Desktop, target.Systemd)
		fmt.Fprintf(&out, "  UID       %-10d   Tools     %d of %d visible on PATH\n", ui.observed.Privileges.EUID, found, len(ui.observed.Tools))
		fmt.Fprintf(&out, "  Managers  %s\n\n", strings.Join(managers, ", "))
		out.WriteString("  Choose a profile or edit the current selection.\n  Edits last for this session only. Review the plan before installing.\n")
	case "profiles":
		for i, id := range ui.data.ProfileIDs {
			p := ui.data.Profiles[id]
			mark := " "
			if plan.Profile == id {
				mark = "*"
			}
			fmt.Fprintf(&out, " %s %d  %-9s %2d  %s\n", mark, i+1, id, len(p.Packages), p.Description)
		}
		out.WriteString("\nNumber  load defaults and replace current edits\n")
	case "packages":
		items := map[string]resolver.Item{}
		for _, item := range plan.Items {
			items[item.ID] = item
		}
		total := len(ui.matches())
		fmt.Fprintf(&out, "Page %d/%d   %d matches   Search %q\n", ui.page+1, max(1, (total+pageSize-1)/pageSize), total, ui.filter)
		for i, t := range ui.rows() {
			mark, status := "[ ]", t.Category
			if item, ok := items[t.ID]; ok {
				mark, status = "[x]", item.Strategy+" / "+item.State
				if item.Reason != nil {
					mark, status = "[!] ", *item.Reason
				}
			} else if slices.Contains(ui.selection.Exclude, t.ID) {
				mark, status = "[-]", "excluded"
			}
			fmt.Fprintf(&out, " %d  %-4s %-25s %s\n", i+1, mark, t.ID, status)
		}
		if total == 0 {
			out.WriteString("  No results. Enter / to clear the search.\n")
		}
		out.WriteString("\nNumber  toggle   ?1  details   /text  search   /  clear   b/n  pages\n")
	case "plan":
		rows := reviewRows(plan)
		start := ui.reviewPage * pageSize
		fmt.Fprintf(&out, "Page %d/%d   b/n  pages   %d confirmed missing native candidates\n", ui.reviewPage+1, max(1, (len(rows)+pageSize-1)/pageSize), len(plan.Operations))
		for _, row := range rows[start:min(start+pageSize, len(rows))] {
			fmt.Fprintln(&out, row)
		}
		out.WriteString("\nOffline snapshot. Repository availability is unverified.\n")
		if slices.Contains(plan.Warnings, "package-inventory-incomplete") {
			out.WriteString("Incomplete local inventory. Verify for current package evidence.\n")
		}
		if plan.Guide != "" {
			fmt.Fprintln(&out, plan.Guide)
		}
		out.WriteString("\nverify  check local state")
		if plan.Compatibility == "eligible" {
			out.WriteString("    preview  manager dry run")
			if !ui.previewOnly {
				out.WriteString("    apply  review & approve")
			}
		}
		out.WriteByte('\n')
	}
	if ui.notice != "" {
		fmt.Fprintf(&out, "\n%s\n", ui.notice)
	}
	out.WriteString("\n[o] Overview   [p] Profiles   [s] Packages   [r] Review   [q] Quit\n› ")
	return out.String()
}

func reviewRows(plan resolver.Plan) []string {
	var rows []string
	for _, item := range plan.Items {
		mapping := "—"
		if item.PackageName != nil {
			mapping = *item.PackageName
		}
		status := item.Strategy + " / " + item.State
		if item.Reason != nil {
			status = "blocked / " + *item.Reason
		}
		rows = append(rows, fmt.Sprintf("  %-21s %-18s %s", item.ID, mapping, status))
	}
	for _, m := range plan.Configuration {
		rows = append(rows, "  Manual configuration   "+m.ID+"   "+m.Repository)
	}
	if len(rows) == 0 {
		return []string{"  Nothing selected. Enter s to choose packages."}
	}
	return rows
}
