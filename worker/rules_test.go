package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

func written(glasses []glass) string {
	parts := []string{}
	for _, each := range glasses {
		parts = append(parts, fmt.Sprintf("%d:%s", each.holds, each.water))
	}
	return strings.Join(parts, " ")
}

func TestRecordedPours(t *testing.T) {
	data, err := os.ReadFile("../tests/pours.json")
	if err != nil {
		t.Fatal(err)
	}
	recorded := []struct {
		Start string
		Pours []int
		End   *string
	}{}
	if err := json.Unmarshal(data, &recorded); err != nil || len(recorded) < 50 {
		t.Fatal(len(recorded), err)
	}
	for _, each := range recorded {
		glasses, can := replay(each.Start, each.Pours)
		if can != (each.End != nil) || can && written(glasses) != *each.End {
			t.Fatalf("%s %v: %v %s", each.Start, each.Pours, can, written(glasses))
		}
	}
}

func TestDays(t *testing.T) {
	seen := map[string]bool{}
	for day := range 364 {
		puzzle := puzzleOf(firstMonday.AddDate(0, 0, day))
		glasses := readPuzzle(puzzle.Puzzle)
		if puzzle.Fewest < 8 || len(glasses) < 6 || len(glasses) > 12 || isSolved(glasses) || seen[puzzle.Puzzle] {
			t.Fatal(day, puzzle)
		}
		seen[puzzle.Puzzle] = true
	}
	if puzzleOf(firstMonday.AddDate(0, 0, 364)).Puzzle != puzzleOf(firstMonday).Puzzle || puzzleOf(firstMonday.AddDate(0, 0, -1)).Puzzle == "" {
		t.Fatal("the days don't go round")
	}
}

func TestWhatDayIsTaken(t *testing.T) {
	morning := time.Date(2026, 12, 29, 9, 0, 0, 0, time.UTC)
	for _, each := range []struct {
		day           string
		at            time.Time
		counts, taken bool
	}{
		{"2026-12-29", morning, true, true}, {"2026-12-28", morning, true, true}, {"2026-12-28", morning.Add(4 * time.Hour), false, true},
		{"2026-12-23", morning, false, true}, {"2026-12-20", morning, false, false}, {"2026-12-30", morning, false, false}, {"never", morning, false, false},
	} {
		if _, counts, taken := puzzleTaken(each.day, each.at); counts != each.counts || taken != each.taken {
			t.Error(each, counts, taken)
		}
	}
}

func TestWeek(t *testing.T) {
	for day, week := range map[string]string{"2026-12-21": "2026-12-21", "2026-12-27": "2026-12-21", "2027-01-01": "2026-12-28"} {
		at, _ := time.Parse(time.DateOnly, day)
		if weekOf(at) != week {
			t.Error(day, weekOf(at))
		}
	}
}
