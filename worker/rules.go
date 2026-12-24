package main

// The rules, the same as the screen's ui/rules.js; tests/pours.json checks both.
// A puzzle is written as its glasses: "4:RYYB 4: 6:KK 3:", each with how much it
// holds and its measures from the bottom up. A glass of 3 is the little cup,
// which takes no stopper and has to be empty at the end.

import (
	"strconv"
	"strings"
)

const cup = 3

type glass struct {
	holds int
	water string
}

func readPuzzle(text string) []glass {
	glasses := []glass{}
	for _, each := range strings.Fields(text) {
		holds, water, _ := strings.Cut(each, ":")
		count, _ := strconv.Atoi(holds)
		glasses = append(glasses, glass{count, water})
	}
	return glasses
}

func mixOf(one, other byte) byte {
	switch string([]byte{min(one, other), max(one, other)}) {
	case "RY":
		return 'O'
	case "BY":
		return 'G'
	case "BR":
		return 'P'
	}
	return 0
}

func (g glass) topRun() int {
	run := 0
	for run < len(g.water) && g.water[len(g.water)-1-run] == g.water[len(g.water)-1] {
		run++
	}
	return run
}

func (g glass) sealed() bool {
	return g.holds != cup && len(g.water) == g.holds && g.topRun() == g.holds
}

func isSolved(glasses []glass) bool {
	for _, each := range glasses {
		if each.water != "" && !each.sealed() {
			return false
		}
	}
	return true
}

// pour changes the glasses, and says whether it could.
func pour(glasses []glass, from, to int) bool {
	if from < 0 || to < 0 || from >= len(glasses) || to >= len(glasses) || from == to {
		return false
	}
	a, b := glasses[from], glasses[to]
	room := b.holds - len(b.water)
	if a.water == "" || a.sealed() || room <= 0 {
		return false
	}
	colour := a.water[len(a.water)-1]
	count := min(a.topRun(), room)
	if b.water == "" || b.water[len(b.water)-1] == colour {
		b.water += strings.Repeat(string(colour), count)
	} else {
		mix := mixOf(colour, b.water[len(b.water)-1])
		if mix == 0 {
			return false
		}
		count = min(count, b.topRun())
		b.water = b.water[:len(b.water)-count] + strings.Repeat(string(mix), 2*count)
	}
	a.water = a.water[:len(a.water)-count]
	glasses[from], glasses[to] = a, b
	return true
}

// replay plays the pours from the start: from, to, from, to … It answers the
// glasses as they stand then, and whether every pour could be.
func replay(puzzle string, pours []int) ([]glass, bool) {
	glasses := readPuzzle(puzzle)
	if len(pours)%2 != 0 {
		return glasses, false
	}
	for at := 0; at < len(pours); at += 2 {
		if !pour(glasses, pours[at], pours[at+1]) {
			return glasses, false
		}
	}
	return glasses, true
}

// mostOf names the colour there is most of, for the day's bottle.
func mostOf(glasses []glass) string {
	counts := map[rune]int{}
	best := 'W'
	for _, each := range glasses {
		for _, colour := range each.water {
			counts[colour]++
		}
	}
	for _, colour := range "RYBOGPKAW" {
		if counts[colour] > counts[best] {
			best = colour
		}
	}
	return string(best)
}

func lightsOf(pours, fewest int) int {
	switch {
	case pours <= fewest:
		return 3
	case pours <= fewest+max(3, (fewest+3)/4):
		return 2
	}
	return 1
}

// pointsOf is what a day gives for the week: ten at the fewest pours, one less
// for each more, and one at least.
func pointsOf(pours, fewest int) int {
	return max(1, 10-max(0, pours-fewest))
}
