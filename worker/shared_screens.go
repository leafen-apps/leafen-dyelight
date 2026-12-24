//go:build wasip1

package main

// Shared by games, with nothing of this one in it: the screen that goes on, and
// the games a person is in the middle of, kept in data/1.sql's tables.

import (
	"encoding/json"
	"math/rand/v2"
	"strconv"
)

type player struct {
	Screen    string `json:"screen,omitempty"`
	Elsewhere bool   `json:"elsewhere"` // another screen of theirs was opened later
	Nameless  bool   `json:"nameless"`
	Learned   int    `json:"learned"`
	Patterns  bool   `json:"patterns"`
}

type game struct {
	Puzzle string `json:"puzzle"`
	Pours  []int  `json:"pours"`
	Hinted bool   `json:"hinted"`
}

// openScreen makes the person's newest screen the one that goes on.
func openScreen(person string) (string, error) {
	screen := strconv.FormatUint(rand.Uint64(), 36)
	return screen, exec(`INSERT INTO players (person, screen) VALUES (?, ?)
		ON CONFLICT (person) DO UPDATE SET screen = excluded.screen`, person, screen)
}

func readPlayer(person, screen string) (player, error) {
	now := player{}
	found, err := rows(`SELECT screen, nameless, learned, patterns FROM players WHERE person = ?`, person)
	if err != nil || len(found) == 0 {
		return now, err
	}
	latest, nameless, patterns := "", 0, 0
	_ = json.Unmarshal(found[0][0], &latest)
	_ = json.Unmarshal(found[0][1], &nameless)
	_ = json.Unmarshal(found[0][2], &now.Learned)
	_ = json.Unmarshal(found[0][3], &patterns)
	now.Nameless, now.Patterns, now.Elsewhere = nameless == 1, patterns == 1, latest != screen
	return now, nil
}

func readGames(person string) (map[string]game, error) {
	games := map[string]game{}
	found, err := rows(`SELECT kind, puzzle, pours, hinted FROM games WHERE person = ?`, person)
	for _, row := range found {
		kind, pours, hinted, each := "", "", 0, game{}
		_ = json.Unmarshal(row[0], &kind)
		_ = json.Unmarshal(row[1], &each.Puzzle)
		_ = json.Unmarshal(row[2], &pours)
		_ = json.Unmarshal([]byte(pours), &each.Pours)
		_ = json.Unmarshal(row[3], &hinted)
		each.Hinted = hinted == 1
		games[kind] = each
	}
	return games, err
}

// keepGame keeps where a game stands, from the screen that goes on alone.
func keepGame(person, screen, kind string, now game) error {
	pours, _ := json.Marshal(now.Pours)
	hinted := 0
	if now.Hinted {
		hinted = 1
	}
	return exec(`INSERT INTO games (person, kind, puzzle, pours, hinted)
		SELECT person, ?, ?, ?, ? FROM players WHERE person = ? AND screen = ?
		ON CONFLICT (person, kind) DO UPDATE SET puzzle = excluded.puzzle, pours = excluded.pours, hinted = excluded.hinted`,
		kind, now.Puzzle, string(pours), hinted, person, screen)
}

func dropGame(person, kind, puzzle string) sqlStep {
	return sqlExec(`DELETE FROM games WHERE person = ? AND kind = ? AND puzzle = ?`, person, kind, puzzle)
}
