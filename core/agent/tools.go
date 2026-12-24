package agent

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"time"
)

// Tool is something that the model can do. It gets JSON that was asked to follow the schema, but nothing
// guarantees that it does.
type Tool struct {
	Name        string
	Description string
	Schema      any
	Call        func(ctx context.Context, input json.RawMessage) Result
}

// Result is what the model gets to see of what a tool did.
type Result struct {
	Text string
	// Picture is a WebP or PNG image, if there is something to look at.
	Picture []byte
	Failed  bool
}

func Failure(err error) Result { return Result{Text: err.Error(), Failed: true} }

// serverName is what the programs call the server that has the tools.
const serverName = "questline"

// toolServer offers tools to one program for as long as it runs. It speaks the Model Context Protocol, listens
// only on this computer, and answers only who knows its token.
type toolServer struct {
	url, token string
	close      func()
}

func serveTools(ctx context.Context, tools []Tool) (*toolServer, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, fmt.Errorf("offer tools: %w", err)
	}
	s := &toolServer{url: "http://" + listener.Addr().String() + "/mcp", token: rand.Text()}
	server := &http.Server{
		Handler:           handleTools(ctx, tools, s.token),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go server.Serve(listener) // It returns when the server is closed.
	s.close = func() { server.Close() }
	return s, nil
}

type rpcRequest struct {
	ID     json.RawMessage `json:"id"`
	Method string          `json:"method"`
	Params struct {
		ProtocolVersion string          `json:"protocolVersion"`
		Name            string          `json:"name"`
		Arguments       json.RawMessage `json:"arguments"`
	} `json:"params"`
}

type object = map[string]any

const maxRequest = 4 << 20

func handleTools(ctx context.Context, tools []Tool, token string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodPost {
			http.Error(w, "only POST", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxRequest))
		if err != nil {
			http.Error(w, "too large", http.StatusRequestEntityTooLarge)
			return
		}
		var req rpcRequest
		if err := json.Unmarshal(body, &req); err != nil {
			http.Error(w, "not JSON", http.StatusBadRequest)
			return
		}
		if len(req.ID) == 0 {
			w.WriteHeader(http.StatusAccepted) // Only a notification.
			return
		}
		reply := object{"jsonrpc": "2.0", "id": req.ID}
		switch req.Method {
		case "initialize":
			version := req.Params.ProtocolVersion
			if version == "" {
				version = "2025-06-18"
			}
			reply["result"] = object{"protocolVersion": version, "capabilities": object{"tools": object{}}, "serverInfo": object{"name": serverName, "version": "1"}}
		case "ping":
			reply["result"] = object{}
		case "tools/list":
			list := []object{}
			for _, t := range tools {
				list = append(list, object{"name": t.Name, "description": t.Description, "inputSchema": t.Schema})
			}
			reply["result"] = object{"tools": list}
		case "tools/call":
			i := slices.IndexFunc(tools, func(t Tool) bool { return t.Name == req.Params.Name })
			if i < 0 {
				reply["error"] = object{"code": -32602, "message": "there is no such tool"}
				break
			}
			// It ends with the turn, and also when the program gives up on it.
			call, cancel := context.WithCancel(ctx)
			stop := context.AfterFunc(r.Context(), cancel)
			result := tools[i].Call(call, req.Params.Arguments)
			stop()
			cancel()
			content := []object{{"type": "text", "text": result.Text}}
			if len(result.Picture) > 0 {
				content = append(content, object{"type": "image", "data": base64.StdEncoding.EncodeToString(result.Picture), "mimeType": http.DetectContentType(result.Picture)})
			}
			reply["result"] = object{"content": content, "isError": result.Failed}
		default:
			reply["error"] = object{"code": -32601, "message": "there is no such method"}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(reply) // Whoever asked is gone if this fails.
	}
}
