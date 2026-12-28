package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

func social(m string) bool { return m == "Instagram" || m == "Facebook" || m == "X" || m == "Threads" }

type post struct{ URL, Text, Published string }

func fetchSocial(s Source) ([]post, error) {
	token := os.Getenv("ENCORE_" + strings.ToUpper(s.Mode) + "_TOKEN")
	if token == "" {
		return nil, fmt.Errorf("未授权")
	}
	api := func(u string) (map[string]any, error) {
		req, err := http.NewRequest("GET", u, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", "Bearer "+token)
		cl := http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		resp, err := cl.Do(req)
		if err != nil {
			return nil, fmt.Errorf("接口不可达")
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return nil, fmt.Errorf("API HTTP %d", resp.StatusCode)
		}
		var data map[string]any
		err = json.NewDecoder(io.LimitReader(resp.Body, 3<<20)).Decode(&data)
		return data, err
	}
	handle := url.PathEscape(s.Account)
	var endpoint string
	graph := "https://graph.facebook.com/v24.0/"
	switch s.Mode {
	case "Instagram":
		id := os.Getenv("ENCORE_IG_BUSINESS_ID")
		if id == "" {
			return nil, fmt.Errorf("缺业务账号 ID")
		}
		endpoint = graph + url.PathEscape(id) + "?fields=" + url.QueryEscape("business_discovery.username("+handle+"){media.limit(25){caption,permalink,timestamp}}")
	case "Facebook":
		id := os.Getenv("ENCORE_FB_PAGE_" + s.Group)
		if id == "" {
			return nil, fmt.Errorf("缺已核验页面 ID")
		}
		endpoint = graph + url.PathEscape(id) + "/posts?fields=message,permalink_url,created_time&limit=25"
	case "Threads":
		endpoint = "https://graph.threads.net/v1.0/profile_posts?username=" + handle + "&fields=text,permalink,timestamp"
	case "X":
		if os.Getenv("ENCORE_X_BILLING_APPROVED") != "yes" {
			return nil, fmt.Errorf("未启用计费")
		}
		d, e := api("https://api.x.com/2/users/by/username/" + handle)
		if e != nil {
			return nil, e
		}
		m, _ := d["data"].(map[string]any)
		id, _ := m["id"].(string)
		if id == "" {
			return nil, fmt.Errorf("账号不可用")
		}
		endpoint = "https://api.x.com/2/users/" + id + "/tweets?tweet.fields=created_at&exclude=replies,retweets&max_results=25"
	}
	data, e := api(endpoint)
	if e != nil {
		return nil, e
	}
	if s.Mode == "Instagram" {
		a, _ := data["business_discovery"].(map[string]any)
		data, _ = a["media"].(map[string]any)
	}
	list, ok := data["data"].([]any)
	if !ok {
		return nil, fmt.Errorf("接口格式或权限异常")
	}
	var out []post
	for _, i := range list {
		m, _ := i.(map[string]any)
		first := func(keys ...string) string {
			for _, k := range keys {
				if t, ok := m[k].(string); ok {
					return t
				}
			}
			return ""
		}
		link := first("permalink", "permalink_url")
		if s.Mode == "X" {
			link = s.Prefix + "/status/" + first("id")
		}
		if allowed(link, "https://") {
			out = append(out, post{link, first("text", "caption", "message"), first("timestamp", "created_time", "created_at")})
		}
	}
	return out, nil
}

var iveRows = regexp.MustCompile(`^(TV|RADIO) (20\d\d)\.(\d\d)\.(\d\d) ([^「]{1,32})「([^」]+)」(.*)$`)
var lsRows = regexp.MustCompile(`^(20\d\d)\.(\d\d) (\d\d) \[ (TV|EVENT＆LIVE) \] (.+)$`)
var structured = regexp.MustCompile(`(?im)^(?:concert|공연명|公演名|show title) *[:：] *([^\n\r]+)\r?\n(?:date|일시|日時) *[:：] *(20\d\d)[-./](\d\d)[-./](\d\d) +(\d\d:\d\d) *\(?(JST|KST)\)? *\r?\n(?:venue|장소|会場) *[:：] *([^\r\n]+)`)
var risky = regexp.MustCompile(`(?i)中止|変更|延期|休演|欠席|キャンセル|연기|취소|변경|cancel|postpon|reschedul|年越し|[0-9]日.*[0-9]日`)
var broadcast = regexp.MustCompile(`(\d{1,2}:\d\d)[ 〜～-]+\d{1,2}:\d\d`)
var showstart = regexp.MustCompile(`(?:開演[ :：]*(\d\d:\d\d)|(\d\d:\d\d)開演)`)

func parseListing(src Source, g Group, u, title, body string) (Event, bool) {
	e := Event{ID: "auto-" + digest([]byte(u))[:16], Groups: []string{g.ID}, Zone: "Asia/Tokyo", Status: "已公布", City: "日本"}
	if risky.MatchString(title) || strings.Contains(body, "公演中止") || strings.Contains(body, "開催延期") {
		return e, false
	}
	if src.Mode == "jp" {
		return parseJP(e, g, title, body)
	}
	if m := iveRows.FindStringSubmatch(title); src.Mode == "ive" && m != nil {
		e.At = m[2] + "-" + m[3] + "-" + m[4]
		e.Title = m[6]
		e.Venue = m[5]
		e.Kind = "电视节目"
		if m[1] == "RADIO" {
			e.Kind = "电台"
		}
		if !strings.Contains(body, e.Title) || !strings.Contains(body, strings.ReplaceAll(e.At, "-", ".")) {
			return e, false
		}
		if b := broadcast.FindStringSubmatch(body); b != nil {
			e.At += " " + fmt.Sprintf("%05s", b[1])
			e.Note = "节目播出起始时间，非单独登台时间。"
		}
	} else if m := lsRows.FindStringSubmatch(title); src.Mode == "ls" && m != nil {
		e.At = m[1] + "-" + m[2] + "-" + m[3]
		e.Title = m[5]
		if !strings.Contains(body, strings.ReplaceAll(e.At, "-", ".")) {
			return e, false
		}
		if m[4] == "TV" {
			e.Kind = "综艺"
		} else if strings.Contains(e.Title, "TOUR") {
			e.Kind = "演唱会"
		} else if strings.Contains(e.Title, "SONIC") {
			e.Kind = "音乐节"
		} else {
			e.Kind = "公开活动"
		}
		if b := showstart.FindAllStringSubmatch(body, -1); len(b) == 1 {
			e.At += " " + b[0][1] + b[0][2]
		}
		if b := regexp.MustCompile(`(?:■会場|【会場】) *([^■【※]{2,48})(?:■|【|※)`).FindStringSubmatch(body); b != nil {
			e.Venue = strings.TrimSpace(b[1])
		}
	} else if m := structured.FindStringSubmatch(body); m != nil && len(structured.FindAllString(body, -1)) == 1 && strings.Contains(strings.ToLower(m[1]), strings.ToLower(g.Name)) && !risky.MatchString(body) {
		e.Title = m[1]
		e.At = m[2] + "-" + m[3] + "-" + m[4] + " " + m[5]
		e.Kind = "演唱会"
		e.Venue = m[7]
		if strings.EqualFold(m[6], "KST") {
			e.City = "韩国"
			e.Zone = "Asia/Seoul"
		}
	} else {
		return e, false
	}
	for _, m := range g.Members {
		if regexp.MustCompile("(?i)\\b" + regexp.QuoteMeta(m[1]) + "\\b").MatchString(title) {
			e.Members = append(e.Members, m[0])
		}
	}
	return e, true
}
func autoload(src Source, g Group, posts []post, s *State, p *Payload, now string) {
	for _, post := range posts {
		u := post.URL
		title := s.Queue[u]
		id := "link-" + digest([]byte(u))[:16]
		old := s.Public.Notices[id]
		if title == "" {
			title = old.Note
		}
		e, ok := parseListing(src, g, u, title, post.Text)
		if !ok {
			if old.ID != "" {
				s.Queue[u] = "原文变动待查 " + title
			}
			continue
		}
		reviewTime := now
		if old.Reviewed != "" {
			reviewTime = old.Reviewed
		}
		n := Notice{ID: id, Source: src.ID, Published: post.Published, URL: u, Reviewed: reviewTime, Reviewer: "规则提取", Note: title}
		p.Notices[id] = n
		e.Refs = []string{id}
		e, err := normalize(e, *p, nil)
		if err != nil {
			delete(p.Notices, id)
			continue
		}
		for _, prior := range p.Events {
			if prior.ID == e.ID || contains(prior.Refs, id) {
				e.ID = prior.ID
				e.Refs = append([]string{}, prior.Refs...)
				break
			}
			if prior.ID != e.ID && contains(prior.Groups, g.ID) && strings.EqualFold(prior.Title, e.Title) && prior.At == e.At && prior.Venue == e.Venue {
				e = prior
				e.Refs = append([]string{}, prior.Refs...)
				if !contains(e.Refs, id) {
					e.Refs = append(e.Refs, id)
				}
				break
			}
		}
		apply(p, e, now)
		delete(s.Queue, u)
	}
}
func refreshPhoto(g *Group, old []Group, get func(string) (string, error), now string) {
	if g.PhotoPattern == "" {
		return
	}
	for _, o := range old {
		if o.ID == g.ID && o.PhotoPage == g.PhotoPage && o.PhotoPattern == g.PhotoPattern && o.Photo != "" {
			g.Photo = o.Photo
			g.PhotoChecked = o.PhotoChecked
			g.PhotoError = o.PhotoError
			g.Release = o.Release
			if t, err := time.Parse(time.RFC3339, o.PhotoChecked); err == nil && time.Since(t) < 2*time.Hour && (o.PhotoError == "" || time.Since(t) < 30*time.Minute) {
				return
			}
		}
	}
	g.PhotoChecked = now
	g.PhotoError = "未匹配团照，保留上次图片"
	b, err := get(g.PhotoPage)
	if err != nil && !(err == io.ErrUnexpectedEOF && strings.Contains(strings.ToLower(b), "</html>")) {
		g.PhotoError = err.Error()
		return
	}
	re, err := regexp.Compile(g.PhotoPattern)
	if err != nil {
		return
	}
	m := re.FindStringSubmatch(b)
	if len(m) != 2 {
		return
	}
	base, _ := url.Parse(g.PhotoPage)
	link, err := base.Parse(m[1])
	if err != nil || link.Scheme != "https" {
		return
	}
	if link.String() != g.Photo {
		g.Release = "官方团体照"
		g.Photo = link.String()
	}
	g.PhotoError = ""
}

var likelyShow = regexp.MustCompile(`(?i)出演決定|公演決定|公演開催|開催決定|concert|world tour|공연 개최`)
var breaks = regexp.MustCompile(`(?i)<(?:br\b[^>]*|/p|/h[1-6]|/div)>`)

func lines(s string) string {
	a := strings.Split(breaks.ReplaceAllString(noise.ReplaceAllString(s, ""), "\n"), "\n")
	var out []string
	for _, b := range a {
		if t := plain(b); t != "" {
			out = append(out, t)
		}
	}
	return strings.Join(out, "\n")
}

// Only match sales windows inside the tour's ticket accordion, never the payment deadline.
var sections = regexp.MustCompile(`<div class="c-accordion__title">`)
var windowJP = regexp.MustCompile(`【受付期間】 *(20\d\d)年(\d{1,2})月(\d{1,2})日\(.\)(\d\d:\d\d)[～〜](?:(20\d\d)年)?(\d{1,2})月(\d{1,2})日\(.\)(\d\d:\d\d)`)

func tourWindows(n Notice, body string) ([]Slot, error) {
	var slots []Slot
	for _, part := range sections.Split(body, -1)[1:] {
		title := strings.SplitN(part, "</div>", 2)[0]
		m := windowJP.FindStringSubmatch(plain(part))
		if m == nil || !strings.Contains(title, "先行") {
			continue
		}
		if m[5] == "" {
			m[5] = m[1]
		}
		a := fmt.Sprintf("%s-%02s-%02s %s", m[1], m[2], m[3], m[4])
		end := fmt.Sprintf("%s-%02s-%02s %s", m[5], m[6], m[7], m[8])
		t := Slot{ID: n.ID + digest([]byte(title))[:10], Platform: "MONSTIEZ (JP)", Name: title, Scope: "埼玉 · 4 月 24、25 日", Zone: "Asia/Tokyo", URL: n.URL, Refs: []string{n.ID}, At: a, Until: end}
		switch {
		case strings.Contains(title, "W会員"):
			t.Name = "双会员预售 · 抽选"
			t.ID = "bmw"
		case strings.Contains(title, "MOBILE"):
			t.Name = "手机会员预售 · 抽选"
			t.ID = "bmm"
			t.Platform = "MONSTIEZ MOBILE (JP)"
		case strings.HasSuffix(title, "(JP) 先行抽選受付"):
			t.ID = "bmn"
			t.Name = "会员预售 · 抽选"
		}
		for _, v := range anchor.FindAllStringSubmatch(part, -1) {
			if allowed(v[1], "https://babymonster-official.jp/") || allowed(v[1], "https://eplus.jp/") {
				if strings.Contains(v[1], "ticket/") || strings.Contains(v[1], "babymonster") {
					t.URL = v[1]
					break
				}
			}
		}
		slots = append(slots, t)
	}
	if len(slots) == 0 || strings.Contains(plain(body), "公演中止") || strings.Contains(plain(body), "公演延期") {
		return nil, fmt.Errorf("票期结构或演出状态改变，需复核")
	}
	return slots, nil
}
