// Package activity knows what the user really did. It asks the warehouse that collects it from their devices, which
// is a server of its own and speaks the Model Context Protocol. It only ever reads.
package activity

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	// How long one question may take.
	patience = 30 * time.Second
	// The most that is read of an answer, and the most of it that is handed to a model.
	maxAnswer = 16 << 20
	maxTold   = 20_000
	// The most rows that the warehouse gives at once.
	maxRows = 5000
)

var (
	errLogin = errors.New("it asks for a login, which the server can't do. Use the address it has at home")
	errDown  = errors.New("it is there, but doesn't work right now")
)

// Warehouse is where the records are.
type Warehouse struct {
	url    string
	client *http.Client
}

// Open doesn't connect yet, so the warehouse may also start later.
func Open(url string) *Warehouse {
	return &Warehouse{url, &http.Client{
		Timeout:   patience,
		Transport: line,
		// Whoever sends us elsewhere wants somebody to log in, and nobody here can.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

type object = map[string]any

// ask puts one question to the warehouse. It keeps no sessions, so there is nothing to begin or to end.
func (w *Warehouse) ask(ctx context.Context, method string, params, into any) error {
	body, err := json.Marshal(object{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.url, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("ask for their records: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	res, err := w.client.Do(req)
	if err != nil {
		return fmt.Errorf("their records can't be reached: %w", err)
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode >= 300 && res.StatusCode < 400, res.StatusCode == http.StatusUnauthorized, res.StatusCode == http.StatusForbidden:
		return errLogin
	case res.StatusCode >= 500:
		return fmt.Errorf("%w: %s", errDown, res.Status)
	case res.StatusCode != http.StatusOK:
		return fmt.Errorf("their records aren't there: %s", res.Status)
	}
	var reply struct {
		Result json.RawMessage `json:"result"`
		Error  *struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxAnswer)).Decode(&reply); err != nil {
		return fmt.Errorf("read their records: %w", err)
	}
	if reply.Error != nil {
		return errors.New(shorten(reply.Error.Message, 600))
	}
	if err := json.Unmarshal(reply.Result, into); err != nil {
		return fmt.Errorf("read their records: %w", err)
	}
	return nil
}

// call uses a tool of the warehouse.
func (w *Warehouse) call(ctx context.Context, tool string, arguments any) (string, error) {
	var result struct {
		Content []struct {
			Text string `json:"text"`
		} `json:"content"`
		IsError bool `json:"isError"`
	}
	if err := w.ask(ctx, "tools/call", object{"name": tool, "arguments": arguments}, &result); err != nil {
		return "", err
	}
	var said strings.Builder
	for _, c := range result.Content {
		said.WriteString(c.Text)
	}
	if result.IsError {
		return "", errors.New(shorten(said.String(), 600))
	}
	return said.String(), nil
}

// Search finds tables and columns by a word.
func (w *Warehouse) Search(ctx context.Context, text string) (string, error) {
	return w.told(ctx, "search", object{"text": text})
}

// Describe tells what is in a table.
func (w *Warehouse) Describe(ctx context.Context, table string) (string, error) {
	return w.told(ctx, "describe_table", object{"table": table})
}

// Query runs SQL. The warehouse makes sure that it can't change anything or reach outside.
func (w *Warehouse) Query(ctx context.Context, sql string) (string, error) {
	return w.told(ctx, "query", object{"sql": sql, "limit": 200})
}

func (w *Warehouse) told(ctx context.Context, tool string, arguments object) (string, error) {
	said, err := w.call(ctx, tool, arguments)
	if len(said) > maxTold {
		said = strings.ToValidUTF8(said[:maxTold], "") + "\n(There is more. Ask for less at once.)"
	}
	return said, err
}

func shorten(s string, most int) string {
	if r := []rune(s); len(r) > most {
		return strings.TrimSpace(string(r[:most])) + "..."
	}
	return s
}
