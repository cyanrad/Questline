package rewards

import (
	"database/sql"
	"errors"
	"testing"
	"time"
)

func TestSharedTime(t *testing.T) {
	f := setup(t)
	ctx := t.Context()
	in := minecraft()
	in.Minutes = n(1)
	r := f.create(in)
	if err := f.Adjust(ctx, r.ID, 1000); err != nil {
		t.Fatal(err)
	}
	f.exec(`INSERT INTO restrictors(name,targets) VALUES('Game','{"windows":["game.exe"]}')`)
	if err := f.Attach(ctx, 1, r.ID); err != nil {
		t.Fatal(err)
	}
	if err := f.Adjust(ctx, r.ID, 999); err == nil {
		t.Fatal("adjusted metered time")
	}
	if _, err := f.Buy(ctx, r.ID); !errors.Is(err, ErrFunds) {
		t.Fatal(err)
	}
	now := time.Now()
	f.now = func() time.Time { return now }
	read := func(want int64, active ...int64) Policy {
		t.Helper()
		p, err := f.Access(ctx, active)
		if err != nil || len(p.Rules) != 1 || p.Rules[0].LeftMS != want {
			t.Fatalf("want %d ms, got %+v (%v)", want, p, err)
		}
		return p
	}
	read(0, 1)
	f.earn(2)
	for i := 1; i <= 2; i++ {
		if _, err := f.Buy(ctx, r.ID); err != nil {
			t.Fatal(err)
		}
		read(int64(i * 60000))
	}
	f.wantCoins(8)
	now = now.Add(time.Hour)
	read(120000, 1, 1)
	now = now.Add(500 * time.Millisecond)
	read(119500, 1)
	read(119500, 1)
	now = now.Add(time.Minute)
	read(117500)
	read(117500, 1)
	if err := f.Emergency(ctx); err != nil {
		t.Fatal(err)
	}
	end := now.Add(10 * time.Minute)
	now = now.Add(8 * time.Minute)
	if err := f.Emergency(ctx); err != nil {
		t.Fatal(err)
	}
	if p := read(117500, 1); p.EmergencyUntil != end.UnixMilli() {
		t.Fatal("emergency extended")
	}
	now = end
	for i := 0; i < 118; i++ {
		read(117500-int64(i*1000), 1)
		now = now.Add(time.Second)
	}
	read(0, 1)
}

func TestRestrictorLock(t *testing.T) {
	f := setup(t)
	ctx := t.Context()
	r := f.create(minecraft())
	if err := f.db.Tx(ctx, func(tx *sql.Tx) error {
		return AddRestrictor(ctx, tx, RestrictorInput{Name: "Gaming", Targets: Targets{Sites: []string{"youtube.com"}}, RewardID: r.ID}, time.Now().UnixMilli())
	}); err != nil {
		t.Fatal(err)
	}
	for _, statement := range []string{
		"DELETE FROM restrictors",
		"UPDATE restrictors SET reward_id=NULL",
		"UPDATE restrictors SET changed_at=0",
		"UPDATE restrictors SET targets='{}'",
		"INSERT OR REPLACE INTO restrictors(id,name,targets) VALUES(1,'Other','{}')",
		"INSERT OR REPLACE INTO restrictors(name,targets,reward_id) VALUES('Other','{}',1)",
	} {
		if _, err := f.db.Exec(statement); err == nil {
			t.Errorf("accepted %s", statement)
		}
	}
	f.age(r.ID, 8*24*time.Hour)
	if err := f.Delete(ctx, r.ID); err == nil {
		t.Error("archived an attached reward")
	}
	item := f.create(Input{Title: "Coffee", Icon: "coffee-cup", Currency: Coin, Price: 5})
	f.exec(`INSERT INTO restrictors(name,targets) VALUES('Another','{"sites":["m.youtube.com"]}')`)
	if err := f.Attach(ctx, 2, item.ID); err == nil {
		t.Error("accepted item")
	}
	other := f.create(Input{Title: "Movies", Icon: "film", Currency: Coin, Price: 10, Minutes: n(1)})
	if err := f.Attach(ctx, 2, other.ID); err == nil {
		t.Error("accepted overlapping sites")
	}
}
