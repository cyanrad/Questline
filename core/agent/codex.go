package agent

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// codexOff is everything that Codex could act with by itself.
var codexOff = []string{"shell_tool", "unified_exec", "apps", "plugins", "hooks", "browser_use", "computer_use", "image_generation", "goals"}

// codexTurn prepares Codex, which reads its settings from the command line. A value that isn't a number or a
// truth value is taken as it is, so nothing in here needs quotes that a command line could lose.
func codexTurn(t Turn, server *toolServer, _ string) (args []string, stdin string, read reader, err error) {
	args = []string{"exec"}
	if t.Session != "" {
		args = append(args, "resume")
	}
	args = append(args, "--json", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules", "--model", t.Choice.Model)
	set := func(name, value string) { args = append(args, "-c", name+"="+value) }
	set("model_reasoning_effort", string(t.Choice.Effort))
	set("sandbox_mode", "read-only")
	set("approval_policy", "never")
	set("web_search", "disabled")
	for _, feature := range codexOff {
		set("features."+feature, "false")
	}
	set("mcp_servers."+serverName+".url", server.url)
	set("mcp_servers."+serverName+".http_headers.Authorization", "Bearer "+server.token)
	// These tools only ever make suggestions, which the user approves in the app.
	set("mcp_servers."+serverName+".default_tools_approval_mode", "approve")
	set("mcp_servers."+serverName+".tool_timeout_sec", "120")
	for _, image := range t.Images {
		args = append(args, "-i", image.Path)
	}
	prompt := t.Prompt
	if t.Session != "" {
		args = append(args, t.Session)
	} else {
		prompt = t.System + "\n\n" + prompt
	}
	return append(args, "-"), prompt, readCodex(), nil
}

func readCodex() reader {
	// An item comes again with all of its text whenever there is more of it.
	said := map[string]string{}
	return func(line []byte, on func(Event)) error {
		var l struct {
			Type     string `json:"type"`
			ThreadID string `json:"thread_id"`
			Message  string `json:"message"`
			Error    struct {
				Message string `json:"message"`
			} `json:"error"`
			Item struct {
				ID     string          `json:"id"`
				Type   string          `json:"type"`
				Text   string          `json:"text"`
				Tool   string          `json:"tool"`
				Status string          `json:"status"`
				Error  json.RawMessage `json:"error"`
				Result struct {
					IsError bool `json:"isError"`
				} `json:"result"`
			} `json:"item"`
		}
		if json.Unmarshal(line, &l) != nil {
			return nil
		}
		switch l.Type {
		case "thread.started":
			on(Event{Kind: Session, Text: l.ThreadID})
		case "turn.failed", "error":
			message := l.Error.Message
			if message == "" {
				message = l.Message
			}
			if strings.HasPrefix(message, "Reconnecting") {
				return nil // It says so while it is still trying.
			}
			if message == "" {
				message = "it gave up"
			}
			return errors.New(brief(message))
		case "item.started", "item.updated", "item.completed":
			kind := Text
			switch l.Item.Type {
			case "mcp_tool_call":
				if l.Type == "item.started" {
					on(Event{Kind: ToolUse, ID: l.Item.ID, Text: l.Item.Tool})
				} else if l.Type == "item.completed" {
					failed := l.Item.Status == "failed" || l.Item.Result.IsError || len(l.Item.Error) > 0 && string(l.Item.Error) != "null"
					on(Event{Kind: ToolDone, ID: l.Item.ID, Failed: failed})
				}
				return nil
			case "reasoning":
				kind = Thought
			case "agent_message":
			default:
				return nil
			}
			more, continued := strings.CutPrefix(l.Item.Text, said[l.Item.ID])
			id := l.Item.ID
			if !continued {
				// It was written anew, so it becomes a piece of its own.
				id = fmt.Sprint(id, "+", len(said))
				more = l.Item.Text
			}
			said[l.Item.ID] = l.Item.Text
			if more != "" {
				on(Event{Kind: kind, ID: id, Text: more})
			}
		}
		return nil
	}
}
