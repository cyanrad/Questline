package agent

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

// claudeTurn prepares Claude Code. Its own tools are switched off, and it doesn't look at anybody's settings.
// Everything long goes through files, because a command line can neither hold it nor quote it on every system.
func claudeTurn(t Turn, server *toolServer, scratch string) (args []string, stdin string, read reader, err error) {
	tools, err := writeJSON(scratch, "tools.json", object{"mcpServers": object{
		serverName: object{"type": "http", "url": server.url, "headers": object{"Authorization": "Bearer " + server.token}},
	}})
	if err != nil {
		return nil, "", nil, err
	}
	system, err := writeFile(scratch, "system.txt", []byte(t.System))
	if err != nil {
		return nil, "", nil, err
	}
	args = []string{
		"-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
		"--tools", "", "--strict-mcp-config", "--mcp-config", tools, "--allowedTools", "mcp__" + serverName + "__*",
		"--setting-sources", "", "--system-prompt-file", system, "--model", t.Choice.Model, "--effort", string(t.Choice.Effort),
	}
	if t.Session != "" {
		args = append(args, "--resume", t.Session)
	}
	content := []object{}
	for _, image := range t.Images {
		raw, err := os.ReadFile(image.Path)
		if err != nil {
			return nil, "", nil, fmt.Errorf("read an attached picture: %w", err)
		}
		content = append(content, object{"type": "image", "source": object{"type": "base64", "media_type": image.Mime, "data": base64.StdEncoding.EncodeToString(raw)}})
	}
	content = append(content, object{"type": "text", "text": t.Prompt})
	message, err := json.Marshal(object{"type": "user", "message": object{"role": "user", "content": content}})
	if err != nil {
		return nil, "", nil, err
	}
	return args, string(message) + "\n", readClaude(), nil
}

func readClaude() reader {
	// Pieces are numbered within one message, and an answer can take several messages.
	message := 0
	return func(line []byte, on func(Event)) error {
		var l struct {
			Type      string   `json:"type"`
			Subtype   string   `json:"subtype"`
			SessionID string   `json:"session_id"`
			IsError   bool     `json:"is_error"`
			Result    string   `json:"result"`
			Errors    []string `json:"errors"`
			Event     struct {
				Type  string `json:"type"`
				Index int    `json:"index"`
				Block struct {
					Type string `json:"type"`
					ID   string `json:"id"`
					Name string `json:"name"`
				} `json:"content_block"`
				Delta struct {
					Type     string `json:"type"`
					Text     string `json:"text"`
					Thinking string `json:"thinking"`
				} `json:"delta"`
			} `json:"event"`
			// Only what came back from tools is of interest in here, and other content has other shapes.
			Message struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
		}
		if json.Unmarshal(line, &l) != nil {
			return nil
		}
		id := strconv.Itoa(message) + "." + strconv.Itoa(l.Event.Index)
		switch l.Type {
		case "system":
			if l.Subtype == "init" {
				on(Event{Kind: Session, Text: l.SessionID})
			}
		case "stream_event":
			switch l.Event.Type {
			case "message_start":
				message++
			case "content_block_start":
				if l.Event.Block.Type == "tool_use" {
					on(Event{Kind: ToolUse, ID: l.Event.Block.ID, Text: toolName(l.Event.Block.Name)})
				}
			case "content_block_delta":
				if text := l.Event.Delta.Text; text != "" {
					on(Event{Kind: Text, ID: id, Text: text})
				}
				if thought := l.Event.Delta.Thinking; thought != "" {
					on(Event{Kind: Thought, ID: id, Text: thought})
				}
			}
		case "user":
			var results []struct {
				Type      string `json:"type"`
				ToolUseID string `json:"tool_use_id"`
				IsError   bool   `json:"is_error"`
			}
			if json.Unmarshal(l.Message.Content, &results) != nil {
				return nil
			}
			for _, r := range results {
				if r.Type == "tool_result" {
					on(Event{Kind: ToolDone, ID: r.ToolUseID, Failed: r.IsError})
				}
			}
		case "result":
			if l.IsError {
				said := strings.TrimSpace(l.Result + " " + strings.Join(l.Errors, " "))
				if said == "" {
					said = "it gave up"
				}
				return errors.New(brief(said))
			}
		}
		return nil
	}
}

func toolName(name string) string { return strings.TrimPrefix(name, "mcp__"+serverName+"__") }
