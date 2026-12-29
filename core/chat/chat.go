// Package chat holds the conversations with the robot.
package chat

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"questline/core/agent"
	"questline/core/event"
	"questline/core/store"
)

const (
	maxText   = 8000
	maxTitle  = 60
	maxImages = 6
	maxImage  = 12 << 20
	// How long the robot may take for one answer. Drawing a whole room takes minutes.
	patience = 25 * time.Minute
	// How often an answer that is being written is shown, and how often it is saved.
	showEvery = 80 * time.Millisecond
	saveEvery = time.Second
	// How much of a conversation is told again to a provider that missed it.
	maxRetold = 12000

	interrupted = "interrupted"
)

var (
	ErrEmpty    = errors.New("say something first")
	ErrBusy     = errors.New("it is still working on the last one")
	ErrNotFound = errors.New("this conversation is gone")
	ErrImage    = errors.New("only PNG, JPEG, WebP and GIF pictures of up to 12 MB can be attached")
	ErrImages   = fmt.Errorf("at most %d pictures at once", maxImages)
)

type PartKind string

const (
	Text    PartKind = "text"
	Thought PartKind = "thought"
	// Tool is something being made. Once it is there, an Idea or a Plan follows.
	Tool PartKind = "tool"
	Idea PartKind = "idea"
	Plan PartKind = "plan"
)

// Part is one piece of an answer, in the order in which it came.
type Part struct {
	Kind PartKind `json:"kind"`
	ID   string   `json:"id"`
	// Text is what was said or thought, or the name of a tool.
	Text   string `json:"text"`
	Done   bool   `json:"done"`
	Failed bool   `json:"failed"`
	// Idea is the number of what was made, which is an Idea or a Plan.
	Idea int64 `json:"idea"`
}

type Role string

const (
	User  Role = "user"
	Robot Role = "robot"
)

type Message struct {
	ID     int64  `json:"id"`
	ChatID int64  `json:"chatId"`
	Role   Role   `json:"role"`
	Parts  []Part `json:"parts"`
	// Images are the names of attached files.
	Images []string `json:"images"`
	Model  string   `json:"model"`
	// Trouble is why it ended early, if it did.
	Trouble   string `json:"trouble"`
	CreatedAt int64  `json:"createdAt"`
	// EndedAt is empty while the robot is still at it.
	EndedAt *int64 `json:"endedAt"`
}

type Chat struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	UpdatedAt int64  `json:"updatedAt"`
}

// State is one conversation, and the names of all others. A new one has ID 0 until something is said.
type State struct {
	Chats    []Chat    `json:"chats"`
	ID       int64     `json:"id"`
	Messages []Message `json:"messages"`
	// Busy is the conversation that the robot is working on, or 0.
	Busy int64 `json:"busy"`
}

// Talker is whoever answers. It is an agent.Agent, except in tests.
type Talker interface {
	Choice(ctx context.Context) (agent.Choice, error)
	Run(ctx context.Context, t agent.Turn, on func(agent.Event)) error
}

// Maker has the tools, and knows what became of what they made.
type Maker interface {
	Tools(conversation string, made func(ids []int64)) []agent.Tool
	Decided(ctx context.Context, chat, since int64) ([]string, error)
}

// Subject is what a set of conversations is about. Each one has its own list, tools and event.
type Subject struct {
	Name   string
	System string
	// Event announces what is said.
	Event string
	// Made is what its tools make.
	Made PartKind
}

type Service struct {
	db      *store.Store
	talker  Talker
	maker   Maker
	subject Subject
	// folder is where attached pictures are kept.
	folder string
	emit   event.Emitter
	now    func() time.Time

	mu      sync.Mutex
	busy    int64
	cancel  context.CancelFunc
	working sync.WaitGroup
}

// New opens the conversations. Whatever was being said when the app was closed ends there.
func New(ctx context.Context, db *store.Store, talker Talker, maker Maker, subject Subject, folder string, emit event.Emitter) (*Service, error) {
	s := &Service{db: db, talker: talker, maker: maker, subject: subject, folder: folder, emit: emit, now: time.Now}
	_, err := db.ExecContext(ctx, `UPDATE chat_messages SET trouble = ?, ended_at = ?
		WHERE ended_at IS NULL AND chat_id IN (SELECT id FROM chats WHERE about = ?)`, interrupted, s.now().UnixMilli(), subject.Name)
	if err != nil {
		return nil, fmt.Errorf("open the conversations: %w", err)
	}
	return s, nil
}

// Latest is the conversation that was last added to, or a new one.
func (s *Service) Latest(ctx context.Context) (State, error) {
	chats, err := s.chats(ctx)
	if err != nil || len(chats) == 0 {
		return State{Chats: chats, Messages: []Message{}}, err
	}
	return s.Open(ctx, chats[0].ID)
}

// Open returns a conversation. 0 is a new one.
func (s *Service) Open(ctx context.Context, id int64) (State, error) {
	state := State{ID: id, Messages: []Message{}}
	var err error
	if state.Chats, err = s.chats(ctx); err != nil {
		return state, err
	}
	if id != 0 && !slices.ContainsFunc(state.Chats, func(c Chat) bool { return c.ID == id }) {
		return state, ErrNotFound
	}
	if state.Messages, err = messages(ctx, s.db, `WHERE chat_id = ? ORDER BY id`, id); err != nil {
		return state, err
	}
	s.mu.Lock()
	state.Busy = s.busy
	s.mu.Unlock()
	return state, nil
}

// Delete takes a conversation off the list. What was made in it stays.
func (s *Service) Delete(ctx context.Context, id int64) (State, error) {
	s.mu.Lock()
	busy := s.busy == id
	s.mu.Unlock()
	if busy {
		return State{}, ErrBusy
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE chats SET deleted_at = ? WHERE id = ? AND about = ? AND deleted_at IS NULL`, s.now().UnixMilli(), id, s.subject.Name); err != nil {
		return State{}, fmt.Errorf("delete conversation: %w", err)
	}
	return s.Latest(ctx)
}

// Say sends a message to the robot and returns right away. What it answers is announced with the event of the subject.
// It is also told how things are around the user right now, which isn't kept.
func (s *Service) Say(ctx context.Context, id int64, text string, images []string, around string) (State, error) {
	text = strings.TrimSpace(text)
	if text == "" && len(images) == 0 {
		return State{}, ErrEmpty
	}
	if len([]rune(text)) > maxText {
		return State{}, fmt.Errorf("a message can have at most %d characters", maxText)
	}
	if len(images) > maxImages {
		return State{}, ErrImages
	}
	attached := []agent.Image{}
	for _, name := range images {
		path, mime, err := s.Image(name)
		if err != nil {
			return State{}, err
		}
		attached = append(attached, agent.Image{Path: path, Mime: mime})
	}
	choice, err := s.talker.Choice(ctx)
	if err != nil {
		return State{}, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy != 0 {
		return State{}, ErrBusy
	}
	turn := agent.Turn{Choice: choice, System: s.subject.System, Images: attached}
	var answer Message
	err = s.db.Tx(ctx, func(tx *sql.Tx) error {
		now := s.now().UnixMilli()
		if id == 0 {
			err := tx.QueryRowContext(ctx, `INSERT INTO chats (about, title, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id`, s.subject.Name, titleOf(text), now, now).Scan(&id)
			if err != nil {
				return fmt.Errorf("start conversation: %w", err)
			}
		} else if res, err := tx.ExecContext(ctx, `UPDATE chats SET updated_at = ? WHERE id = ? AND about = ? AND deleted_at IS NULL`, now, id, s.subject.Name); err != nil {
			return fmt.Errorf("go on with a conversation: %w", err)
		} else if n, err := res.RowsAffected(); err != nil || n == 0 {
			return errors.Join(err, ErrNotFound)
		}
		if turn.Session, turn.Prompt, err = s.prompt(ctx, tx, id, choice.Provider, text); err != nil {
			return err
		}
		if around != "" {
			turn.Prompt = around + "\n\n" + turn.Prompt
		}
		if _, err := insert(ctx, tx, Message{ChatID: id, Role: User, Parts: []Part{{Kind: Text, ID: "said", Text: text, Done: true}}, Images: images, CreatedAt: now, EndedAt: &now}); err != nil {
			return err
		}
		answer, err = insert(ctx, tx, Message{ChatID: id, Role: Robot, Parts: []Part{}, Images: []string{}, Model: choice.ModelName(), CreatedAt: now})
		return err
	})
	if err != nil {
		return State{}, err
	}
	// It outlives the call, but not the app.
	work, cancel := context.WithTimeout(context.WithoutCancel(ctx), patience)
	s.busy, s.cancel = id, cancel
	s.working.Add(1)
	go func() {
		defer s.working.Done()
		defer cancel()
		s.answer(work, turn, answer)
	}()
	state := State{ID: id, Busy: id}
	if state.Chats, err = s.chats(ctx); err != nil {
		return state, err
	}
	state.Messages, err = messages(ctx, s.db, `WHERE chat_id = ? ORDER BY id`, id)
	return state, err
}

// answer runs a turn and keeps the message up to date with it.
func (s *Service) answer(ctx context.Context, turn agent.Turn, m Message) {
	saving := context.WithoutCancel(ctx)
	var mu sync.Mutex // Tools report from another goroutine than the words.
	var shown, saved time.Time
	show := func(always bool) {
		if now := time.Now(); always || now.Sub(shown) >= showEvery {
			shown = now
			s.emit(s.subject.Event, m.copy())
			if always || now.Sub(saved) >= saveEvery {
				saved = now
				_ = update(saving, s.db, m) // The next one, or the last one, tries again.
			}
		}
	}
	find := func(kind PartKind, id string) *Part {
		i := slices.IndexFunc(m.Parts, func(p Part) bool { return p.Kind == kind && p.ID == id })
		if i < 0 {
			// Something new begins, so whatever was being said is over.
			for n := range m.Parts {
				if m.Parts[n].Kind != Tool {
					m.Parts[n].Done = true
				}
			}
			m.Parts = append(m.Parts, Part{Kind: kind, ID: id})
			i = len(m.Parts) - 1
		}
		return &m.Parts[i]
	}

	turn.Tools = s.maker.Tools(fmt.Sprintf("%d %s", m.ChatID, turn.Choice.Provider), func(ids []int64) {
		mu.Lock()
		defer mu.Unlock()
		for _, id := range ids {
			p := find(s.subject.Made, fmt.Sprint(s.subject.Made, "-", id))
			p.Idea, p.Done = id, true
		}
		show(true)
	})
	session := turn.Session
	err := s.talker.Run(ctx, turn, func(e agent.Event) {
		mu.Lock()
		defer mu.Unlock()
		switch e.Kind {
		case agent.Session:
			session = e.Text
		case agent.Text:
			find(Text, e.ID).Text += e.Text
		case agent.Thought:
			find(Thought, e.ID).Text += e.Text
		case agent.ToolUse:
			find(Tool, e.ID).Text = e.Text
			show(true)
		case agent.ToolDone:
			p := find(Tool, e.ID)
			p.Done, p.Failed = true, e.Failed
			show(true)
		}
		show(false)
	})

	mu.Lock()
	defer mu.Unlock()
	now := s.now().UnixMilli()
	m.EndedAt = &now
	for i := range m.Parts {
		m.Parts[i].Done = true
	}
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		m.Trouble = "it took too long"
	case errors.Is(err, context.Canceled):
		m.Trouble = "stopped"
	case err != nil:
		m.Trouble = err.Error()
	}
	if saveErr := update(saving, s.db, m); saveErr != nil && m.Trouble == "" {
		m.Trouble = saveErr.Error()
	}
	if session != "" {
		_, saveErr := s.db.ExecContext(saving, `
			INSERT INTO chat_sessions (chat_id, provider, session, seen) VALUES (?, ?, ?, ?)
			ON CONFLICT (chat_id, provider) DO UPDATE SET session = excluded.session, seen = excluded.seen`, m.ChatID, turn.Choice.Provider, session, m.ID)
		if saveErr != nil && m.Trouble == "" {
			m.Trouble = saveErr.Error()
		}
	}
	s.mu.Lock()
	s.busy = 0
	s.mu.Unlock()
	s.emit(s.subject.Event, m.copy())
}

// prompt puts together what the provider hasn't heard yet: what others said in the meantime, what became of its
// ideas, and what the user says now.
func (s *Service) prompt(ctx context.Context, tx *sql.Tx, chat int64, provider agent.Provider, text string) (session, prompt string, err error) {
	var seen int64
	err = tx.QueryRowContext(ctx, `SELECT session, seen FROM chat_sessions WHERE chat_id = ? AND provider = ?`, chat, provider).Scan(&session, &seen)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", "", fmt.Errorf("read session: %w", err)
	}
	missed, err := messages(ctx, tx, `WHERE chat_id = ? AND id > ? ORDER BY id`, chat, seen)
	if err != nil {
		return "", "", err
	}
	var b strings.Builder
	if len(missed) > 0 {
		var told strings.Builder
		for _, m := range missed {
			for _, p := range m.Parts {
				switch p.Kind {
				case Text:
					fmt.Fprintf(&told, "%s: %s\n", m.Role, p.Text)
				case Idea, Plan:
					fmt.Fprintf(&told, "robot made %s %d\n", p.Kind, p.Idea)
				}
			}
		}
		story := []rune(told.String())
		b.WriteString("[What was said before in this conversation]\n" + string(story[max(len(story)-maxRetold, 0):]) + "[/What was said before]\n\n")
	}
	var since sql.NullInt64
	if err := tx.QueryRowContext(ctx, `SELECT max(created_at) FROM chat_messages WHERE chat_id = ? AND role = 'user'`, chat).Scan(&since); err != nil {
		return "", "", fmt.Errorf("read when they last talked: %w", err)
	}
	if since.Valid {
		decided, err := s.maker.Decided(ctx, chat, since.Int64)
		if err != nil {
			return "", "", err
		}
		if len(decided) > 0 {
			b.WriteString("[Since then: " + strings.Join(decided, "; ") + "]\n\n")
		}
	}
	if text == "" {
		text = "Look at what I attached."
	}
	b.WriteString(text)
	return session, b.String(), nil
}

// Stop makes the robot give up on what it is doing.
func (s *Service) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.busy != 0 {
		s.cancel()
	}
}

// Close stops, and waits until nothing uses the database any more.
func (s *Service) Close() {
	s.Stop()
	s.working.Wait()
}

// types are the pictures that every provider understands.
var types = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}

// Attach keeps a picture for a message, and returns its name. It comes in base64, with or without the head of a data URL.
func (s *Service) Attach(data string) (string, error) {
	if head, body, ok := strings.Cut(data, ","); ok && strings.HasPrefix(head, "data:") {
		data = body
	}
	if base64.StdEncoding.DecodedLen(len(data)) > maxImage+2 {
		return "", ErrImage
	}
	raw, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return "", ErrImage
	}
	// What it says it is doesn't matter. What it is does.
	ext, ok := types[http.DetectContentType(raw)]
	if !ok || len(raw) > maxImage {
		return "", ErrImage
	}
	if err := os.MkdirAll(s.folder, 0o700); err != nil {
		return "", fmt.Errorf("keep the picture: %w", err)
	}
	name := strings.ToLower(rand.Text()) + ext
	if err := os.WriteFile(filepath.Join(s.folder, name), raw, 0o600); err != nil {
		return "", fmt.Errorf("keep the picture: %w", err)
	}
	return name, nil
}

// Image finds an attached picture by its name.
func (s *Service) Image(name string) (path, mime string, err error) {
	for m, ext := range types {
		if filepath.Ext(name) == ext {
			mime = m
		}
	}
	if mime == "" || name != filepath.Base(name) || strings.ContainsAny(name, `/\:`) {
		return "", "", ErrImage
	}
	path = filepath.Join(s.folder, name)
	if info, err := os.Stat(path); err != nil || !info.Mode().IsRegular() {
		return "", "", ErrImage
	}
	return path, mime, nil
}

func titleOf(text string) string {
	line, _, _ := strings.Cut(text, "\n")
	if line == "" {
		return "A picture"
	}
	if r := []rune(line); len(r) > maxTitle {
		return strings.TrimSpace(string(r[:maxTitle])) + "..."
	}
	return line
}

func (s *Service) chats(ctx context.Context) ([]Chat, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, title, updated_at FROM chats WHERE about = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC`, s.subject.Name)
	if err != nil {
		return nil, fmt.Errorf("read conversations: %w", err)
	}
	defer rows.Close()
	list := []Chat{}
	for rows.Next() {
		var c Chat
		if err := rows.Scan(&c.ID, &c.Title, &c.UpdatedAt); err != nil {
			return nil, err
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

func messages(ctx context.Context, q store.Querier, where string, args ...any) ([]Message, error) {
	rows, err := q.QueryContext(ctx, `SELECT id, chat_id, role, parts, images, model, trouble, created_at, ended_at FROM chat_messages `+where, args...)
	if err != nil {
		return nil, fmt.Errorf("read messages: %w", err)
	}
	defer rows.Close()
	list := []Message{}
	for rows.Next() {
		var m Message
		var parts, images string
		if err := rows.Scan(&m.ID, &m.ChatID, &m.Role, &parts, &images, &m.Model, &m.Trouble, &m.CreatedAt, &m.EndedAt); err != nil {
			return nil, err
		}
		if err := errors.Join(json.Unmarshal([]byte(parts), &m.Parts), json.Unmarshal([]byte(images), &m.Images)); err != nil {
			return nil, fmt.Errorf("read message %d: %w", m.ID, err)
		}
		list = append(list, m)
	}
	return list, rows.Err()
}

func insert(ctx context.Context, tx *sql.Tx, m Message) (Message, error) {
	if m.Images == nil {
		m.Images = []string{}
	}
	parts, err := json.Marshal(m.Parts)
	if err != nil {
		return m, err
	}
	images, err := json.Marshal(m.Images)
	if err != nil {
		return m, err
	}
	err = tx.QueryRowContext(ctx, `INSERT INTO chat_messages (chat_id, role, parts, images, model, created_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
		m.ChatID, m.Role, string(parts), string(images), m.Model, m.CreatedAt, m.EndedAt).Scan(&m.ID)
	if err != nil {
		return m, fmt.Errorf("keep message: %w", err)
	}
	return m, nil
}

func update(ctx context.Context, q store.Querier, m Message) error {
	parts, err := json.Marshal(m.Parts)
	if err != nil {
		return err
	}
	if _, err := q.ExecContext(ctx, `UPDATE chat_messages SET parts = ?, trouble = ?, ended_at = ? WHERE id = ?`, string(parts), m.Trouble, m.EndedAt, m.ID); err != nil {
		return fmt.Errorf("keep message: %w", err)
	}
	return nil
}

// copy is safe to hand out while the message goes on.
func (m Message) copy() Message {
	m.Parts = slices.Clone(m.Parts)
	return m
}
