package server

import (
	"errors"
	"fmt"
	"time"
)

type LevelConfig struct {
	Key    string `json:"level"`
	Name   string `json:"name"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Mines  int    `json:"mines"`
}

var Levels = map[string]LevelConfig{
	"easy":    {Key: "easy", Name: "轻松", Width: 9, Height: 9, Mines: 10},
	"classic": {Key: "classic", Name: "经典", Width: 12, Height: 12, Mines: 26},
	"expert":  {Key: "expert", Name: "挑战", Width: 16, Height: 16, Mines: 50},
	"hell":    {Key: "hell", Name: "地狱", Width: 30, Height: 16, Mines: 99},
}

type FlagColorOption struct {
	Key  string `json:"key"`
	Name string `json:"name"`
}

var FlagColors = []FlagColorOption{
	{Key: "coral", Name: "珊瑚橙"},
	{Key: "sky", Name: "晴空蓝"},
	{Key: "emerald", Name: "翡翠绿"},
	{Key: "amber", Name: "琥珀金"},
	{Key: "violet", Name: "丁香紫"},
	{Key: "rose", Name: "蔷薇粉"},
	{Key: "cyan", Name: "青碧色"},
	{Key: "crimson", Name: "绯红色"},
	{Key: "lime", Name: "青柠绿"},
	{Key: "indigo", Name: "靛蓝色"},
	{Key: "orchid", Name: "兰花粉"},
	{Key: "slate", Name: "月影银"},
}

var flagColorNames = func() map[string]string {
	m := make(map[string]string, len(FlagColors))
	for _, c := range FlagColors {
		m[c.Key] = c.Name
	}
	return m
}()

func DefaultFlagColor() string {
	return FlagColors[0].Key
}

func ValidFlagColor(key string) bool {
	_, ok := flagColorNames[key]
	return ok
}

func FlagColorName(key string) string {
	if name, ok := flagColorNames[key]; ok {
		return name
	}
	return FlagColors[0].Name
}

type Cell struct {
	Mine       bool
	Open       bool
	Flag       bool
	FlagBy     int64
	FlagColor  string
	Question   bool
	QuestionBy int64
	Count      int
}

type PublicCell struct {
	Open       bool   `json:"open"`
	Flag       bool   `json:"flag"`
	FlagBy     int64  `json:"flagBy,omitempty"`
	FlagColor  string `json:"flagColor,omitempty"`
	Question   bool   `json:"question,omitempty"`
	QuestionBy int64  `json:"questionBy,omitempty"`
	Count      *int   `json:"count,omitempty"`
	Mine       *bool  `json:"mine,omitempty"`
}

type ReviveNotice struct {
	By        string `json:"by"`
	Used      int    `json:"used"`
	Max       int    `json:"max"`
	Remaining int    `json:"remaining"`
	At        int64  `json:"at"`
}

type Game struct {
	Level       string
	Name        string
	Width       int
	Height      int
	Mines       int
	Round       int
	Status      string // ready, playing, won, lost
	StartedAt   *int64
	EndedAt     *int64
	Exploded    *int
	MaxRevives  int
	RevivesUsed int
	LastRevive  *ReviveNotice
	Cells       []Cell
}

type PublicGameView struct {
	Level       string        `json:"level"`
	Name        string        `json:"name"`
	Width       int           `json:"width"`
	Height      int           `json:"height"`
	Mines       int           `json:"mines"`
	Round       int           `json:"round"`
	Status      string        `json:"status"`
	StartedAt   *int64        `json:"startedAt"`
	EndedAt     *int64        `json:"endedAt"`
	Exploded    *int          `json:"exploded,omitempty"`
	MaxRevives  int           `json:"maxRevives"`
	RevivesUsed int           `json:"revivesUsed"`
	LastRevive  *ReviveNotice `json:"lastRevive,omitempty"`
	Opened      int           `json:"opened"`
	Flags       int           `json:"flags"`
	Cells       []PublicCell  `json:"cells"`
}

type ActResult struct {
	Opened  int
	Text    string
	Sound   string
	Revived bool
}

func CreateGame(level string, round int) (*Game, error) {
	if level == "" {
		level = "classic"
	}
	cfg, ok := Levels[level]
	if !ok {
		return nil, errors.New("请选择有效的难度")
	}
	if round < 1 {
		round = 1
	}
	return &Game{
		Level:      cfg.Key,
		Name:       cfg.Name,
		Width:      cfg.Width,
		Height:     cfg.Height,
		Mines:      cfg.Mines,
		Round:      round,
		Status:     "ready",
		MaxRevives: 1,
		Cells:      make([]Cell, cfg.Width*cfg.Height),
	}, nil
}

func Neighbors(index, width, height int) []int {
	x := index % width
	y := index / width
	list := make([]int, 0, 8)
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			if (dx != 0 || dy != 0) && x+dx >= 0 && x+dx < width && y+dy >= 0 && y+dy < height {
				list = append(list, (y+dy)*width+(x+dx))
			}
		}
	}
	return list
}

func (g *Game) plant(first int) {
	excluded := make(map[int]struct{}, 9)
	excluded[first] = struct{}{}
	for _, n := range Neighbors(first, g.Width, g.Height) {
		excluded[n] = struct{}{}
	}
	candidates := make([]int, 0, len(g.Cells)-len(excluded))
	for i := range g.Cells {
		if _, skip := excluded[i]; !skip {
			candidates = append(candidates, i)
		}
	}
	for i := 0; i < g.Mines && i < len(candidates); i++ {
		j := i + cryptoRandInt(len(candidates)-i)
		candidates[i], candidates[j] = candidates[j], candidates[i]
		g.Cells[candidates[i]].Mine = true
	}
	for i := range g.Cells {
		cnt := 0
		for _, n := range Neighbors(i, g.Width, g.Height) {
			if g.Cells[n].Mine {
				cnt++
			}
		}
		g.Cells[i].Count = cnt
	}
	now := time.Now().UnixMilli()
	g.Status = "playing"
	g.StartedAt = &now
}

func (g *Game) Act(actionType string, index int) (*ActResult, error) {
	return g.ActBy(actionType, index, 0, "")
}

func (g *Game) ActBy(actionType string, index int, actorID int64, flagColor string) (*ActResult, error) {
	if index < 0 || index >= len(g.Cells) {
		return nil, errors.New("无效的棋格")
	}
	if actionType != "reveal" && actionType != "flag" && actionType != "question" && actionType != "chord" {
		return nil, errors.New("无效的操作")
	}
	if g.Status == "won" || g.Status == "lost" {
		return nil, nil
	}

	cell := &g.Cells[index]
	if actionType == "flag" {
		if cell.Open {
			return nil, nil
		}
		flagCount := 0
		for _, c := range g.Cells {
			if c.Flag {
				flagCount++
			}
		}
		if !cell.Flag && flagCount >= g.Mines {
			return nil, errors.New("标记数量已达到雷数")
		}
		cell.Flag = !cell.Flag
		if cell.Flag {
			cell.Question = false
			cell.QuestionBy = 0
			if !ValidFlagColor(flagColor) {
				flagColor = DefaultFlagColor()
			}
			cell.FlagBy = actorID
			cell.FlagColor = flagColor
			return &ActResult{Opened: 0, Text: "插了一面旗", Sound: "flag"}, nil
		}
		cell.FlagBy = 0
		cell.FlagColor = ""
		return &ActResult{Opened: 0, Text: "收回了一面旗", Sound: "unflag"}, nil
	}

	if actionType == "question" {
		if cell.Open {
			return nil, nil
		}
		cell.Question = !cell.Question
		if cell.Question {
			cell.Flag = false
			cell.FlagBy = 0
			cell.FlagColor = ""
			cell.QuestionBy = actorID
			return &ActResult{Opened: 0, Text: "标了一个问号", Sound: "question"}, nil
		}
		cell.QuestionBy = 0
		return &ActResult{Opened: 0, Text: "取消了一个问号", Sound: "unflag"}, nil
	}

	var queue []int
	if actionType == "chord" {
		if !cell.Open || cell.Count == 0 {
			return nil, nil
		}
		adj := Neighbors(index, g.Width, g.Height)
		flags := 0
		for _, i := range adj {
			if g.Cells[i].Flag {
				flags++
			}
		}
		if flags != cell.Count {
			return nil, nil
		}
		for _, i := range adj {
			if !g.Cells[i].Flag && !g.Cells[i].Open {
				queue = append(queue, i)
			}
		}
		if len(queue) == 0 {
			return nil, nil
		}
		for _, i := range queue {
			if g.Cells[i].Mine && g.RevivesUsed < g.MaxRevives {
				g.RevivesUsed++
				remaining := g.MaxRevives - g.RevivesUsed
				return &ActResult{
					Opened:  0,
					Revived: true,
					Text:    fmt.Sprintf("触雷触发复活（剩余 %d/%d 次）", remaining, g.MaxRevives),
				}, nil
			}
		}
	} else {
		if cell.Flag || cell.Open {
			return nil, nil
		}
		if g.Status == "ready" {
			g.plant(index)
		}
		if cell.Mine && g.RevivesUsed < g.MaxRevives {
			g.RevivesUsed++
			remaining := g.MaxRevives - g.RevivesUsed
			return &ActResult{
				Opened:  0,
				Revived: true,
				Text:    fmt.Sprintf("触雷触发复活（剩余 %d/%d 次）", remaining, g.MaxRevives),
			}, nil
		}
		queue = []int{index}
	}

	opened := 0
	visited := make(map[int]struct{}, len(queue))
	for len(queue) > 0 {
		i := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		if _, seen := visited[i]; seen {
			continue
		}
		c := &g.Cells[i]
		if c.Open || c.Flag {
			continue
		}
		visited[i] = struct{}{}
		c.Open = true
		c.Question = false
		c.QuestionBy = 0
		if c.Mine {
			now := time.Now().UnixMilli()
			exp := i
			g.Status = "lost"
			g.Exploded = &exp
			g.EndedAt = &now
			break
		}
		opened++
		if c.Count == 0 {
			queue = append(queue, Neighbors(i, g.Width, g.Height)...)
		}
	}

	if g.Status != "lost" {
		totalOpenSafe := 0
		for _, c := range g.Cells {
			if c.Open && !c.Mine {
				totalOpenSafe++
			}
		}
		if totalOpenSafe == len(g.Cells)-g.Mines {
			now := time.Now().UnixMilli()
			g.Status = "won"
			g.EndedAt = &now
		}
	}

	if opened == 0 && g.Status != "lost" {
		return nil, nil
	}

	res := &ActResult{Opened: opened}
	if g.Status == "lost" {
		res.Text = "触到了地雷，本局结束"
	} else {
		res.Text = fmt.Sprintf("挖开了 %d 格", opened)
		if g.Status != "won" {
			if opened > 1 {
				res.Sound = "sweep"
			} else {
				res.Sound = "dig"
			}
		}
	}
	return res, nil
}

func (g *Game) UpdatePlayerFlagColor(userID int64, color string) {
	if userID == 0 || !ValidFlagColor(color) {
		return
	}
	for i := range g.Cells {
		if g.Cells[i].Flag && g.Cells[i].FlagBy == userID {
			g.Cells[i].FlagColor = color
		}
	}
}

func (g *Game) Public() PublicGameView {
	ended := g.Status == "won" || g.Status == "lost"
	opened := 0
	flags := 0
	cells := make([]PublicCell, len(g.Cells))
	for i, c := range g.Cells {
		if c.Open && !c.Mine {
			opened++
		}
		if c.Flag {
			flags++
		}
		pc := PublicCell{
			Open:       c.Open,
			Flag:       c.Flag,
			FlagBy:     c.FlagBy,
			FlagColor:  c.FlagColor,
			Question:   c.Question,
			QuestionBy: c.QuestionBy,
		}
		if c.Open || ended {
			cnt := c.Count
			mine := c.Mine
			pc.Count = &cnt
			pc.Mine = &mine
		}
		cells[i] = pc
	}
	return PublicGameView{
		Level:       g.Level,
		Name:        g.Name,
		Width:       g.Width,
		Height:      g.Height,
		Mines:       g.Mines,
		Round:       g.Round,
		Status:      g.Status,
		StartedAt:   g.StartedAt,
		EndedAt:     g.EndedAt,
		Exploded:    g.Exploded,
		MaxRevives:  g.MaxRevives,
		RevivesUsed: g.RevivesUsed,
		LastRevive:  g.LastRevive,
		Opened:      opened,
		Flags:       flags,
		Cells:       cells,
	}
}
