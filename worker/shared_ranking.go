//go:build wasip1

package main

// Shared by games, with nothing of this one in it: the first few of a list and
// the reader's own place, with the names of those who left theirs in.

import "encoding/json"

const ranked = 10

type placed struct {
	Place int    `json:"place"`
	Name  string `json:"name"` // "" for one who left it out, or whom the reader can't be told
	Score int    `json:"score"`
	Mine  bool   `json:"mine"`
}

type ranking struct {
	First []placed `json:"first"`
	Mine  *placed  `json:"mine"`
	Count int      `json:"count"` // how many are in it
}

// readRanking ranks what a query answers as (person, score). Those with the
// same score share a place.
func readRanking(person, order, query string, args ...any) (ranking, error) {
	now := ranking{First: []placed{}}
	found, err := rows(`SELECT place, r.person, score, coalesce(nameless, 0), line, count FROM (
			SELECT person, score, rank() OVER (ORDER BY score `+order+`) AS place,
				row_number() OVER (ORDER BY score `+order+`, person) AS line, count(*) OVER () AS count
			FROM (`+query+`)) r LEFT JOIN players p ON p.person = r.person
		WHERE line <= ? OR r.person = ? ORDER BY line`, append(args, ranked, person)...)
	if err != nil {
		return now, err
	}
	people := []string{}
	for _, row := range found {
		each, who, nameless, line := placed{}, "", 0, 0
		_ = json.Unmarshal(row[0], &each.Place)
		_ = json.Unmarshal(row[1], &who)
		_ = json.Unmarshal(row[2], &each.Score)
		_ = json.Unmarshal(row[3], &nameless)
		_ = json.Unmarshal(row[4], &line)
		_ = json.Unmarshal(row[5], &now.Count)
		if nameless == 0 {
			each.Name = who // its ID, till the names are read below
			people = append(people, who)
		}
		if each.Mine = who == person; each.Mine {
			mine := each
			now.Mine = &mine
		}
		if line <= ranked {
			now.First = append(now.First, each)
		}
	}
	if len(people) == 0 {
		return now, nil
	}
	names, err := peopleNames(people...)
	if err != nil {
		return now, err
	}
	for index := range now.First {
		now.First[index].Name = names[now.First[index].Name]
	}
	if now.Mine != nil {
		now.Mine.Name = names[now.Mine.Name]
	}
	return now, nil
}
