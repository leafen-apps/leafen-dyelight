//go:build wasip1

// Dyelight's worker. Each action is a function the screen runs by name (the
// manifest's actions); host.go is the SDK's helper. The rules are in rules.go
// and the day's puzzles in daily.go.
//
// The screen says what a person reads: a refusal here is for whoever works on it.
package main

import (
	"encoding/json"
	"strconv"
	"time"
)

const mostPours = 2000 // numbers in one game, two a pour

type standing struct {
	player
	Day       dayPuzzle       `json:"day"`
	Next      int             `json:"next"` // seconds until the next day's puzzle
	Games     map[string]game `json:"games"`
	Solved    [][3]int        `json:"solved"` // the numbered puzzles: number, pours, lights
	Days      []dayKept       `json:"days"`   // one's own days, the newest first
	Today     ranking         `json:"today"`
	Week      ranking         `json:"week"`
	Yesterday yesterday       `json:"yesterday"`
}

type dayKept struct {
	Day    string `json:"day"`
	Pours  int    `json:"pours"`
	Fewest int    `json:"fewest"`
	Colour string `json:"colour"`
}

type yesterday struct {
	Fewest int `json:"fewest"` // it can be solved in
	Best   int `json:"best"`   // of anyone here, 0 for no one
	Count  int `json:"count"`  // who solved it
	Same   int `json:"same"`   // who had as many pours as the reader, the reader left out
}

// act runs an action for a person with an account, and answers what it does.
func act(input any, does func(person string) (any, error)) int32 {
	from := readTold()
	if from.Person == nil {
		return fail("Records are kept for people with an account.")
	}
	if len(from.Input) > 0 && json.Unmarshal(from.Input, input) != nil {
		return fail("The input isn't as this action takes it.")
	}
	answer, err := does(from.Person.ID)
	if err != nil {
		println(err.Error())
		return fail("The records couldn't be reached.")
	}
	return output(answer)
}

func readStanding(person, screen string) (now standing, err error) {
	if now.player, err = readPlayer(person, screen); err != nil {
		return now, err
	}
	at := time.Now().UTC()
	now.Day = puzzleOf(at)
	now.Next = int(at.Truncate(24*time.Hour).AddDate(0, 0, 1).Sub(at).Seconds())
	if now.Games, err = readGames(person); err != nil {
		return now, err
	}
	now.Solved = [][3]int{}
	found, err := rows(`SELECT puzzle, pours, lights FROM solved WHERE person = ? ORDER BY puzzle DESC LIMIT 1000`, person)
	if err != nil {
		return now, err
	}
	for _, row := range found {
		each := [3]int{}
		for index := range each {
			_ = json.Unmarshal(row[index], &each[index])
		}
		now.Solved = append(now.Solved, each)
	}
	now.Days = []dayKept{}
	if found, err = rows(`SELECT day, pours, fewest, colour FROM days WHERE person = ? ORDER BY day DESC LIMIT 800`, person); err != nil {
		return now, err
	}
	for _, row := range found {
		each := dayKept{}
		_ = json.Unmarshal(row[0], &each.Day)
		_ = json.Unmarshal(row[1], &each.Pours)
		_ = json.Unmarshal(row[2], &each.Fewest)
		_ = json.Unmarshal(row[3], &each.Colour)
		now.Days = append(now.Days, each)
	}
	if now.Today, err = readRanking(person, "ASC", `SELECT person, pours AS score FROM days WHERE day = ?`, now.Day.Day); err != nil {
		return now, err
	}
	monday := weekOf(at)
	if now.Week, err = readRanking(person, "DESC", `SELECT person, sum(points) AS score FROM days WHERE day >= ? AND day <= ? GROUP BY person`, monday, now.Day.Day); err != nil {
		return now, err
	}
	before := puzzleOf(at.AddDate(0, 0, -1))
	now.Yesterday.Fewest = before.Fewest
	if found, err = rows(`SELECT count(*), coalesce(min(pours), 0), coalesce(sum(person <> ?1 AND pours = (SELECT pours FROM days WHERE day = ?2 AND person = ?1)), 0)
		FROM days WHERE day = ?2`, person, before.Day); err != nil {
		return now, err
	}
	_ = json.Unmarshal(found[0][0], &now.Yesterday.Count)
	_ = json.Unmarshal(found[0][1], &now.Yesterday.Best)
	_ = json.Unmarshal(found[0][2], &now.Yesterday.Same)
	return now, nil
}

// open makes this the person's screen that goes on, and gives it what it starts from.
//
//go:wasmexport open
func open() int32 {
	return act(&struct{}{}, func(person string) (any, error) {
		screen, err := openScreen(person)
		if err != nil {
			return nil, err
		}
		now, err := readStanding(person, screen)
		now.Screen = screen
		return now, err
	})
}

// look reads how things stand. It is in the manifest's reads.
//
//go:wasmexport look
func look() int32 {
	asked := struct{ Screen string }{}
	return act(&asked, func(person string) (any, error) { return readStanding(person, asked.Screen) })
}

type played struct {
	Screen string
	Kind   string // "day" or "way", the numbered puzzles
	Puzzle string // the day, or the number
	Pours  []int
	Hinted bool // the lantern showed a way: two lights at most
}

func (asked played) named() bool {
	if asked.Kind == "day" {
		_, err := time.Parse(time.DateOnly, asked.Puzzle)
		return err == nil
	}
	number, err := strconv.Atoi(asked.Puzzle)
	return asked.Kind == "way" && err == nil && number >= 1 && number <= 100000
}

// save keeps where a game stands, after each pour.
//
//go:wasmexport save
func save() int32 {
	asked := played{}
	return act(&asked, func(person string) (any, error) {
		if !asked.named() || len(asked.Pours) > mostPours {
			return map[string]any{"kept": false}, nil
		}
		if err := keepGame(person, asked.Screen, asked.Kind, game{asked.Puzzle, asked.Pours, asked.Hinted}); err != nil {
			return nil, err
		}
		now, err := readPlayer(person, asked.Screen)
		return map[string]any{"kept": !now.Elsewhere, "elsewhere": now.Elsewhere}, err
	})
}

// finish keeps a solved puzzle. The day's is played again here from its start,
// and what comes out is what counts; pours that can't be, or don't solve it,
// keep nothing. A numbered puzzle is the person's own and ranks nowhere.
//
//go:wasmexport finish
func finish() int32 {
	asked := struct {
		played
		Fewest int
	}{}
	return act(&asked, func(person string) (any, error) {
		no := map[string]any{"kept": false}
		if !asked.named() || len(asked.Pours) == 0 || len(asked.Pours) > mostPours {
			return no, nil
		}
		count := len(asked.Pours) / 2
		if asked.Kind == "way" {
			number, _ := strconv.Atoi(asked.Puzzle)
			if asked.Fewest < 1 || count < asked.Fewest {
				return no, nil
			}
			lights := lightsOf(count, asked.Fewest)
			if asked.Hinted {
				lights = min(lights, 2)
			}
			if _, err := sqlBatch(
				sqlExec(`INSERT INTO solved (person, puzzle, pours, lights) VALUES (?, ?, ?, ?)
					ON CONFLICT (person, puzzle) DO UPDATE SET pours = min(pours, excluded.pours), lights = max(lights, excluded.lights)`,
					person, number, count, lights),
				dropGame(person, asked.Kind, asked.Puzzle)); err != nil {
				return nil, err
			}
		} else {
			puzzle, points, taken := puzzleTaken(asked.Puzzle, time.Now())
			if !taken {
				return no, nil
			}
			given := 0
			if points {
				given = pointsOf(count, puzzle.Fewest)
			}
			glasses, can := replay(puzzle.Puzzle, asked.Pours)
			if !can || !isSolved(glasses) {
				return no, nil
			}
			if _, err := sqlBatch(
				sqlExec(`INSERT INTO days (person, day, pours, fewest, points, colour) VALUES (?, ?, ?, ?, ?, ?)
					ON CONFLICT (person, day) DO UPDATE SET pours = excluded.pours, points = max(points, excluded.points), colour = excluded.colour
					WHERE excluded.pours < pours`,
					person, puzzle.Day, count, puzzle.Fewest, given, mostOf(glasses)),
				dropGame(person, asked.Kind, asked.Puzzle)); err != nil {
				return nil, err
			}
		}
		now, err := readStanding(person, asked.Screen)
		return map[string]any{"kept": true, "standing": now}, err
	})
}

// settings keeps how a person has it: their name out of the rankings, the
// patterns in the water, and how far they have learned.
//
//go:wasmexport settings
func settings() int32 {
	asked := struct {
		Screen             string
		Nameless, Patterns bool
		Learned            int
	}{}
	return act(&asked, func(person string) (any, error) {
		number := func(yes bool) int { // the app's data has whole numbers, no yes and no
			if yes {
				return 1
			}
			return 0
		}
		if err := exec(`INSERT INTO players (person, nameless, patterns, learned) VALUES (?, ?, ?, ?)
			ON CONFLICT (person) DO UPDATE SET nameless = excluded.nameless, patterns = excluded.patterns,
				learned = max(learned, excluded.learned)`,
			person, number(asked.Nameless), number(asked.Patterns), min(max(asked.Learned, 0), 1000)); err != nil {
			return nil, err
		}
		return readStanding(person, asked.Screen)
	})
}

// clear deletes all that is kept of the person's games; how they set it up stays.
//
//go:wasmexport clear
func clearAll() int32 {
	asked := struct{ Screen string }{}
	return act(&asked, func(person string) (any, error) {
		if _, err := sqlBatch(
			sqlExec(`DELETE FROM games WHERE person = ?`, person),
			sqlExec(`DELETE FROM solved WHERE person = ?`, person),
			sqlExec(`DELETE FROM days WHERE person = ?`, person)); err != nil {
			return nil, err
		}
		return readStanding(person, asked.Screen)
	})
}

func main() {}
