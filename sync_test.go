package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

func sample() (Config, Event) {
	group := Group{ID: "test", Name: "Band", Members: [][]string{{"aa", "A", "甲"}}}
	a := Source{ID: "feed", Group: "test", Publisher: "Official", Account: "Official", Platform: "web", Prefix: "https://example.org/news/", Evidence: "https://example.org/", Reason: "fixture", Minutes: 60}
	n := Notice{ID: "one", Source: a.ID, URL: a.Prefix + "one", Reviewer: "qa", Reviewed: "1", Checks: []string{"Band"}, Extract: map[string]string{"start": `Show (\d+:\d+)`}}
	e := Event{ID: "show", Groups: []string{"test"}, Title: "Band tour", Zone: "America/New_York", At: "2027-06-01 {one.start}", Refs: []string{"one"}, Status: "已公布"}
	return Config{Groups: []Group{group}, Sources: []Source{a}, Notices: []Notice{n}, Events: []Event{e}}, e
}
func TestTime(t *testing.T) {
	for _, row := range [][]string{{"2027-06-01 20:00", "America/New_York", "2027-06-02 08:00"}, {"2027-01-01 20:00", "America/New_York", "2027-01-02 09:00"}, {"2027-01-01 00:10", "Asia/Seoul", "2026-12-31 23:10"}} {
		ms, err := stamp(row[0], row[1])
		loc, _ := time.LoadLocation("Asia/Shanghai")
		if err != nil || time.UnixMilli(ms).In(loc).Format("2006-01-02 15:04") != row[2] {
			t.Fatal(row)
		}
	}
	for _, d := range []string{"", "2027-06-03"} {
		if s, e := stamp(d, "Asia/Tokyo"); s != 0 || e != nil {
			t.Fatal("fabricated time")
		}
	}
	for _, d := range []string{"2027-02-30", "2027-03-14 02:30"} {
		if _, e := stamp(d, "America/New_York"); e == nil {
			t.Fatal(d)
		}
	}
}
func TestLifecycle(t *testing.T) {
	c, _ := sample()
	s := State{}
	body := "Band Show 20:00"
	run := func() {
		t.Helper()
		if err := syncAll("", c, &s, true, func(string) (string, error) {
			if body == "" {
				return "", fmt.Errorf("offline")
			}
			return body, nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	run()
	run()
	if len(s.Public.Events) != 1 || len(s.Public.History["show"]) != 0 {
		t.Fatal("duplicate")
	}
	body = ""
	run()
	if len(s.Public.Events) != 1 || s.Public.Health["feed"].Problem == "" {
		t.Fatal("lost on failure")
	}
	body = "Band Show 21:00"
	run()
	if s.Public.Events[0].At != "2027-06-01 20:00" || len(s.Queue) == 0 {
		t.Fatal("changed source not held")
	}
	c.Notices[0].Reviewed = "2"
	for _, status := range []string{"延期", "改期", "取消"} {
		c.Events[0].Status = status
		c.Events[0].Members = []string{"aa"}
		run()
		run()
		if s.Public.Events[0].Status != status || len(s.Public.Events) != 1 {
			t.Fatal(status)
		}
	}
	if len(s.Public.History["show"]) != 3 {
		t.Fatal("bad history")
	}
}
func TestMissingSource(t *testing.T) {
	c, e := sample()
	p := Payload{Groups: c.Groups, Notices: map[string]Notice{"one": c.Notices[0]}}
	e.At = ""
	e.Refs = nil
	if _, err := normalize(e, p, nil); err == nil {
		t.Fatal("no refs")
	}
	e.Refs = []string{"ghost"}
	if _, err := normalize(e, p, nil); err == nil {
		t.Fatal("unknown source")
	}
	e.Refs = []string{"one"}
	e.Members = []string{"other"}
	if _, err := normalize(e, p, nil); err == nil {
		t.Fatal("member")
	}
	e.Members = nil
	e.Tickets = []Slot{{Name: "test", ID: "a", Scope: "x", Zone: "Asia/Tokyo"}}
	if _, err := normalize(e, p, nil); err == nil {
		t.Fatal("missing sale ref")
	}
	for _, bad := range []string{"https://example.org.evil.com/news/1", "http://example.org/news/1", "https://other.test/", "javascript:alert(1)"} {
		if allowed(bad, "https://example.org/news/") {
			t.Fatal("domain")
		}
	}
}
func TestAutomaticMerge(t *testing.T) {
	c, _ := sample()
	s := State{Queue: map[string]string{}}
	p := Payload{Groups: c.Groups, History: map[string][]Revision{}, Notices: map[string]Notice{}}
	for i := 0; i < 3; i++ {
		src := c.Sources[0]
		src.ID = fmt.Sprint(i % 2)
		u := "https://example.org/news/" + src.ID
		autoload(src, c.Groups[0], []post{{u, "Concert: Band tour\nDate: 2027-05-16 19:00 (KST)\nVenue: Hall", ""}}, &s, &p, "now")
	}
	if len(p.Events) != 1 || len(p.Events[0].Refs) != 2 {
		t.Fatal(p.Events)
	}
}
func TestAutoReject(t *testing.T) {
	c, _ := sample()
	a := c.Sources[0]
	a.Mode = "ive"
	for _, r := range []string{"TV 2026.01.01 ABC「Show」中止", "TV 2026.01.01 ABC「Show」年越し", "NEWS 2026.01.01 ABC「Show」"} {
		if _, ok := parseListing(a, c.Groups[0], "", r, r); ok {
			t.Fatal(r)
		}
	}
}
func TestPublication(t *testing.T) {
	b, err := os.ReadFile("web/data.js")
	if err != nil {
		t.Fatal(err)
	}
	var p Payload
	if err = json.Unmarshal(b[12:len(b)-1], &p); err != nil {
		t.Fatal(err)
	}
	ids := map[string]bool{}
	for _, e := range p.Events {
		if ids[e.ID] || !validRefs(p, e.Refs) {
			t.Fatal(e.ID)
		}
		ids[e.ID] = true
		if _, err := normalize(e, p, nil); err != nil {
			t.Fatal(err)
		}
		if e.ID == "bm24" && len(e.Tickets) < 4 {
			t.Fatal("missing new stage")
		}
		if e.ID == "ps27" && (len(e.Refs) != 2 || e.At != "2027-06-05" || e.Stamp != 0) {
			t.Fatal(e)
		}
		for _, r := range e.Refs {
			if strings.Contains(p.Notices[r].URL, "example.org") {
				t.Fatal("fixture escaped")
			}
		}
	}
	if len(p.Groups) < 6 || len(p.Events) < 30 {
		t.Fatal("coverage")
	}
}

func TestTourWindows(t *testing.T) {
	html := `<div class="c-accordion__title">MONSTIEZ MOBILE (JP) 先行抽選受付</div><p>【受付期間】</p><p>2026年12月23日(水)18:00～12月27日(日)23:59</p><p>【抽選結果確認・入金期間】2027年1月9日(土)12:00～1月13日(水)21:00</p>`
	ts, e := tourWindows(Notice{ID: "ref"}, html)
	if e != nil || len(ts) != 1 || ts[0].At != "2026-12-23 18:00" || ts[0].Until != "2026-12-27 23:59" {
		t.Fatal(ts, e)
	}
}
func TestPhotoRefresh(t *testing.T) {
	g := Group{ID: "g", Photo: "https://example.org/old.jpg", PhotoPattern: `src="(/group/[^"]+)"`, PhotoPage: "https://example.org/profile"}
	refreshPhoto(&g, nil, func(string) (string, error) { return `<img src="/member/a.jpg"><img src="/group/oct.jpg">`, nil }, "2026-10-01T00:00:00Z")
	if g.Photo != "https://example.org/group/oct.jpg" || g.Release != "官方团体照" {
		t.Fatal(g)
	}
	refreshPhoto(&g, nil, func(string) (string, error) { return "", fmt.Errorf("offline") }, "2026-10-02T00:00:00Z")
	if g.Photo != "https://example.org/group/oct.jpg" || g.PhotoError == "" {
		t.Fatal(g)
	}
}
func TestManualReview(t *testing.T) {
	d := t.TempDir()
	c, e := sample()
	c.Sources[0].Minutes = 0
	config := d + "/config.json"
	patch := d + "/patch.json"
	storeFile(config, encode(c))
	e.At = "2027-06-01 19:00"
	n := c.Notices[0]
	n.ID = "two"
	n.URL = c.Sources[0].Prefix + "two"
	n.Note = "verified"
	e.Refs = []string{"two"}
	storeFile(patch, encode(Config{Notices: []Notice{n}, Events: []Event{e}}))
	if err := review(patch, config); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(config)
	json.Unmarshal(b, &c)
	if len(c.Events) != 1 || len(c.Events[0].Refs) != 2 {
		t.Fatal("old refs lost")
	}
	n.URL = "https://unofficial.example.com/fan"
	storeFile(patch, encode(Config{Notices: []Notice{n}, Events: []Event{e}}))
	if review(patch, config) == nil {
		t.Fatal("wrong origin")
	}
}

func TestOfficialCalendar(t *testing.T) {
	src := Source{Group: "act", Mode: "jp", Feed: "https://example.org/schedule/", Prefix: "https://example.org/schedule/"}
	title := "Radio Special"
	html := "<p>2027.02.01</p><p>|</p><p>RADIO</p><a href='/schedule/123?CateID='>" + title + "</a>"
	q := map[string]string{}
	if err := discoverJP(src, html, nil, q); err != nil {
		t.Fatal(err)
	}
	u := src.Feed + "123"
	e, ok := parseListing(src, Group{ID: "act"}, u, q[u], "2027.02.01 Radio Special 放送時間：9:30～")
	if !ok || e.At != "2027-02-01 09:30" || len(e.Members) > 0 {
		t.Fatal(e)
	}
	if _, ok = parseListing(src, Group{ID: "act"}, u, q[u], "2027.02.02 Radio Special"); ok {
		t.Fatal("mismatch")
	}
}
func TestOfficialMonth(t *testing.T) {
	dir := t.TempDir()
	src := Source{Group: "day6", ID: "jyp-day6", Feed: "https://day6.jype.com/schedule"}
	now := time.Now().UTC().Format(time.RFC3339)
	data := monthFile{src.Feed, now, []calendarRow{{"2026-12-31", "SBS 2026 연기대상 (Young K)", "S"}, {"2026-12-27", "Event", "E"}}}
	if err := os.WriteFile(dir+"/calendar-day6.json", encode(data), 0600); err != nil {
		t.Fatal(err)
	}
	p := Payload{Groups: []Group{{ID: "day6", Members: [][]string{{"young", "Young K", "영케이"}}}}, Health: map[string]Check{}, Notices: map[string]Notice{}, Sources: []Source{src}, History: map[string][]Revision{}}
	for i := 0; i < 2; i++ {
		importMonth(dir, src, &p, map[string]string{}, now)
	}
	if len(p.Events) != 2 || len(p.Events[0].Members) != 1 || len(p.Events[1].Members) != 0 || len(p.History) > 0 {
		t.Fatal(p.Events)
	}
}
func TestLineup(t *testing.T) {
	p := Payload{Events: []Event{{ID: "a", Title: "SBS 2026 가요대전", At: "2026-12-24", Groups: []string{"A"}, Refs: []string{"ka"}}, {ID: "b", Title: "2026 SBS 가요대전", At: "2026-12-24 16:30", Groups: []string{"B"}, Refs: []string{"kb"}}, {ID: "c", Title: "2026 SBS 가요대전", At: "2026-12-25"}}}
	v := display(p)
	if len(v.Events) != 2 || len(v.Events[0].Refs) != 2 || v.Events[0].ID != "b" || len(p.Events[0].Groups) != 1 {
		t.Fatal(v.Events)
	}
}

func TestBroadcastList(t *testing.T) {
	cfg, _ := sample()
	p := Payload{Groups: cfg.Groups, Notices: map[string]Notice{}, History: map[string][]Revision{}}
	src := Source{ID: "tbs-cdtv", Feed: "https://www.tbs.co.jp/cdtv_livelive/"}
	page := `<script type="application/ld+json">{"@graph":[{"@type":"TVSeries","name":"Program"},{"@type":"BroadcastEvent","startDate":"2027-04-05T23:00:00+09:00"},{"@type":"ItemList","@id":"x#performerList","itemListElement":[{"item":{"name":"Band"}}]},{"@type":"BreadcrumbList","itemListElement":[{"item":"https://example.com"}]}]}</script>`
	for _, html := range []string{page, page, strings.Replace(page, "23:00", "23:55", 1)} {
		if err := broadcastList(src, html, &p, "now"); err != nil {
			t.Fatal(err)
		}
	}
	if len(p.Events) != 1 || len(p.History[p.Events[0].ID]) != 1 || len(p.Events[0].Members) != 0 || p.Events[0].At != "2027-04-05 23:55" {
		t.Fatal(p)
	}
	if broadcastList(src, strings.Replace(page, "Band", "Band XX", 1), &p, "now") == nil {
		t.Fatal("needs review")
	}
}
