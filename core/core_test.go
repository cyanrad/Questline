package core

import (
	"os/exec"
	"strings"
	"testing"
)

func TestCoreDoesNotImportWails(t *testing.T) {
	out, err := exec.Command("go", "list", "-deps", "./...").CombinedOutput()
	if err != nil {
		t.Fatalf("go list: %v\n%s", err, out)
	}
	for dep := range strings.FieldsSeq(string(out)) {
		if strings.Contains(dep, "wailsapp") || dep == "questline/services" {
			t.Errorf("core depends on %s", dep)
		}
	}
}
