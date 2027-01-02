package device

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/user"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"

	"questline/platform"
	"questline/restrictors"
)

//go:embed Restrictors.ps1
var script []byte

const (
	// setupFlag starts the app as an administrator, only to install the helper. See main.go.
	setupFlag = "--restrictors-setup"

	scriptName, helperName = "Restrictors.ps1", "questline-helper.exe"
	// Windows keeps here which names it asks somebody else for.
	policyKey     = `SYSTEM\CurrentControlSet\Services\Dnscache\Parameters\DnsPolicyConfig`
	policyComment = "Questline Restrictors"
)

// Home is where the helper lives with everything it remembers. Only an administrator can change anything in there.
func Home() (string, error) {
	base, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0)
	return filepath.Join(base, "Questline"), err
}

// Protected tells whether this process may change what is in there.
func Protected() bool { return windows.GetCurrentProcessToken().IsElevated() }

// Ask returns what the helper says about itself, or an error if it isn't there.
func Ask(ctx context.Context) (Report, error) { return ask(ctx, http.MethodGet, "/status") }

// Emergency has the helper open everything on this computer for a while.
func Emergency(ctx context.Context) error {
	_, err := ask(ctx, http.MethodPost, "/emergency")
	return err
}

// LookForUpdate has the helper look for a newer version of itself now.
func LookForUpdate(ctx context.Context) error {
	_, err := ask(ctx, http.MethodPost, "/update")
	return err
}

func ask(ctx context.Context, method, path string) (Report, error) {
	var out Report
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	r, err := http.NewRequestWithContext(ctx, method, "http://"+Address+path, nil)
	if err != nil {
		return out, err
	}
	r.Header.Set(askHeader, "1")
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		return out, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return out, errors.New(res.Status)
	}
	return out, json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&out)
}

// Enable installs the helper. Windows asks for an administrator, and this waits for the answer.
func Enable(ctx context.Context) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	me, err := user.Current()
	if err != nil {
		return err
	}
	quote := func(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }
	command := fmt.Sprintf(`$ErrorActionPreference = 'Stop'; $p = Start-Process -FilePath %s -ArgumentList %s -Verb RunAs -Wait -PassThru; exit $p.ExitCode`,
		quote(exe), quote(setupFlag+` "`+me.Username+`"`))
	// Somebody has to answer a question first.
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	if err := platform.Command(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command).Run(); err != nil {
		return errors.New("the restrictors were not turned on, because Windows needs an administrator to allow it")
	}
	// It takes a moment to start.
	for range 20 {
		if _, err := Ask(ctx); err == nil {
			return nil
		}
		sleep(ctx, 500*time.Millisecond)
	}
	return errors.New("the restrictors were installed but don't start")
}

// Install puts the helper in its place and has Windows start it. It needs an administrator.
func Install(ctx context.Context, username string) error {
	home, err := Home()
	if err != nil {
		return err
	}
	if !Protected() {
		return errors.New("only an administrator can do this")
	}
	if err := os.MkdirAll(home, 0o755); err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if err := Replace(exe); err != nil {
		return err
	}
	// One of an earlier version may be running.
	_ = platform.Command(ctx, "schtasks.exe", "/end", "/tn", policyComment).Run()
	if who, err := user.Lookup(username); err == nil {
		old := fmt.Sprintf("%s (%s)", policyComment, who.Uid)
		_ = platform.Command(ctx, "schtasks.exe", "/end", "/tn", old).Run()
		_ = platform.Command(ctx, "schtasks.exe", "/delete", "/tn", old, "/f").Run()
	}
	return run(ctx, "-Helper", filepath.Join(home, helperName), "-User", username)
}

// Replace makes the helper out of a newer program. The one that is running only notices after it has ended.
func Replace(with string) error {
	home, err := Home()
	if err != nil {
		return err
	}
	helper := filepath.Join(home, helperName)
	raw, err := os.ReadFile(with)
	if err != nil {
		return err
	}
	if err := os.WriteFile(helper+".new", raw, 0o755); err != nil {
		return err
	}
	// Windows lets nobody write over a program that runs, but it can be moved.
	_ = os.Remove(helper + ".old")
	if err := os.Rename(helper, helper+".old"); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return os.Rename(helper+".new", helper)
}

// setNetwork has Windows ask the helper for the addresses of every site that can be named.
func setNetwork(ctx context.Context) error {
	if err := run(ctx, "-Names", strings.Join(restrictors.Names(restrictors.Rewards()...), ",")); err != nil {
		return err
	}
	if !networked() {
		return errors.New("windows didn't keep it")
	}
	return nil
}

// networked tells whether it does that already.
func networked() bool {
	all, err := registry.OpenKey(registry.LOCAL_MACHINE, policyKey, registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return false
	}
	defer all.Close()
	rules, err := all.ReadSubKeyNames(-1)
	if err != nil {
		return false
	}
	var names []string
	for _, rule := range rules {
		k, err := registry.OpenKey(all, rule, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		if comment, _, err := k.GetStringValue("Comment"); err == nil && comment == policyComment {
			found, _, _ := k.GetStringsValue("Name")
			names = append(names, found...)
		}
		k.Close()
	}
	// An older version may not have known all of them.
	return !slices.ContainsFunc(restrictors.Names(restrictors.Rewards()...), func(name string) bool { return !slices.Contains(names, name) })
}

// run starts the script from where only an administrator can change it.
func run(ctx context.Context, args ...string) error {
	home, err := Home()
	if err != nil {
		return err
	}
	file := filepath.Join(home, scriptName)
	if err := os.WriteFile(file, script, 0o644); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	cmd := platform.Command(ctx, "powershell.exe", append([]string{"-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-File", file}, args...)...)
	if out, err := cmd.CombinedOutput(); err != nil {
		reason, _, _ := strings.Cut(strings.TrimSpace(string(out)), "\n")
		return fmt.Errorf("set up the restrictors: %s", strings.TrimSpace(reason))
	}
	return nil
}
