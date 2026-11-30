package handlers

import (
	"strings"
	"time"
)

func reportTimestamp(value string) (time.Time, bool) {
	for _, format := range []string{time.RFC3339Nano, "2006-01-02 15:04:05", "2006-01-02"} {
		if parsed, err := time.Parse(format, strings.TrimSpace(value)); err == nil {
			return parsed, true
		}
	}
	return time.Time{}, false
}

// Reporting weeks set targets only when at least seven days remain.
// Assignment and piscine resumption are independent: the later date wins.
func meetingEligibility(start, end time.Time, assigned, resumed string, excluded bool) (eligibleFrom string, target int, deferred bool) {
	eligible := start
	cutoff := end.AddDate(0, 0, -7)
	if parsed, ok := reportTimestamp(assigned); ok && parsed.After(eligible) {
		eligible = parsed
	}
	deferred = eligible.After(cutoff)
	if parsed, ok := reportTimestamp(resumed); ok && parsed.After(eligible) {
		eligible = parsed
	}
	// A later month's pass does not erase this month's recorded piscine exclusion.
	deferred = deferred || (!excluded && eligible.After(cutoff))
	eligibleFrom = eligible.UTC().Format(time.RFC3339)
	if excluded || deferred {
		return eligibleFrom, 0, deferred
	}
	day := eligible.In(start.Location()).Day()
	target = 4 - (day-1)/7
	if target < 1 {
		target = 1
	}
	return eligibleFrom, target, false
}
