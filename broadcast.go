package main

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"
)

var tvJSON = regexp.MustCompile(`(?is)<script\b[^>]*type=["']application/ld\+json["'][^>]*>(.*?)</script>`)

// Only use a broadcaster's own dated performer list. Rankings and archived segments
// elsewhere on the same page cannot imply future participation.
func broadcastList(s Source, page string, p *Payload, now string) error {
	if s.ID != "tbs-cdtv" || s.Feed != "https://www.tbs.co.jp/cdtv_livelive/" {
		return fmt.Errorf("节目地址不匹配")
	}
	for _, block := range tvJSON.FindAllStringSubmatch(page, -1) {
		var graph struct {
			Nodes []struct {
				Type                     string `json:"@type"`
				ID                       string `json:"@id"`
				Name, StartDate, EndDate string
				Items                    json.RawMessage `json:"itemListElement"`
			} `json:"@graph"`
		}
		if json.Unmarshal([]byte(block[1]), &graph) != nil {
			continue
		}
		var title, at, until string
		names := map[string]bool{}
		for _, n := range graph.Nodes {
			switch n.Type {
			case "TVSeries":
				title = n.Name
			case "BroadcastEvent":
				at = n.StartDate
				until = n.EndDate
			case "ItemList":
				if strings.HasSuffix(n.ID, "#performerList") {
					var items []struct{ Item struct{ Name string } }
					if json.Unmarshal(n.Items, &items) != nil {
						continue
					}
					for _, v := range items {
						names[strings.ToLower(strings.TrimSpace(v.Item.Name))] = true
					}
				}
			}
		}
		start, err := time.Parse(time.RFC3339, at)
		if err != nil || !strings.HasSuffix(at, "+09:00") || title == "" || len(names) == 0 {
			continue
		}
		id := "link-cdtv-" + start.Format("20060102")
		e := Event{ID: "auto-" + id, Title: title, Refs: []string{id}, Zone: "Asia/Tokyo", Kind: "电视节目", Status: "已公布", At: start.Format("2006-01-02 15:04"), City: "日本", Venue: "TBS", Note: "节目直播窗口，出演顺序及实际登台时间以电视台公布为准。"}
		if end, er := time.Parse(time.RFC3339, until); er == nil && end.After(start) && strings.HasSuffix(until, "+09:00") {
			e.Until = end.Format("2006-01-02 15:04")
		}
		for _, g := range p.Groups {
			if names[strings.ToLower(g.Name)] {
				e.Groups = append(e.Groups, g.ID)
			}
		}
		if len(e.Groups) == 0 {
			if _, exists := p.Notices[id]; exists {
				return fmt.Errorf("原阵容不在新版名单，待复核")
			}
			return nil
		}
		old := p.Notices[id]
		n := Notice{ID: id, Source: s.ID, URL: s.Feed, Reviewer: "TBS BroadcastEvent + performerList", Reviewed: now, Note: at}
		if old.Note == at {
			n.Reviewed = old.Reviewed
		}
		p.Notices[id] = n
		out, err := normalize(e, *p, nil)
		if err != nil {
			return err
		}
		apply(p, out, now)
		return nil
	}
	return fmt.Errorf("未取得节目时段与阵容，保留原记录")
}
