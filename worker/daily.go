package main

// The day's puzzle: worker/days.txt has a year of them, a week a block and a
// day a line from Monday on, each with the fewest pours it can be solved in.

import (
	_ "embed"
	"strconv"
	"strings"
	"time"
)

//go:embed days.txt
var daysText string

type dayPuzzle struct {
	Day    string `json:"day"`
	Puzzle string `json:"puzzle"`
	Fewest int    `json:"fewest"`
}

var firstMonday = time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)

func puzzleOf(day time.Time) dayPuzzle {
	day = day.UTC().Truncate(24 * time.Hour)
	lines := strings.Split(strings.TrimSpace(daysText), "\n")
	at := int(day.Sub(firstMonday).Hours()/24) % len(lines)
	if at < 0 {
		at += len(lines)
	}
	fewest, puzzle, _ := strings.Cut(lines[at], " ")
	count, _ := strconv.Atoi(fewest)
	return dayPuzzle{day.Format(time.DateOnly), puzzle, count}
}

const (
	grace = 12 * time.Hour // yesterday's counts till noon, for whoever was still at it
	late  = 7              // days one played while cut off may come in, for the shelf alone
)

// puzzleTaken finds the puzzle of a day a result is still taken for, and says
// whether it counts for the week.
func puzzleTaken(name string, now time.Time) (puzzle dayPuzzle, counts, taken bool) {
	now = now.UTC()
	for back := 0; back <= late; back++ {
		if puzzle = puzzleOf(now.AddDate(0, 0, -back)); puzzle.Day == name {
			return puzzle, back == 0 || puzzleOf(now.Add(-grace)).Day == name, true
		}
	}
	return dayPuzzle{}, false, false
}
