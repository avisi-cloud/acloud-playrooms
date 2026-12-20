package local

import (
	"encoding/json"
	"reflect"
	"testing"
)

func testKeepRunningKey(contextName, organisation, user, playhouse, room string) string {
	scope, _ := json.Marshal([]string{contextName, organisation, user})
	key, _ := json.Marshal([]string{string(scope), playhouse, room})
	return string(key)
}

func TestMigrateKeepRunningUserMovesOnlyKeysOfThisContextAndUserName(t *testing.T) {
	keys := []string{
		testKeepRunningKey("demo", "avisi", "staging", "playhouse-a", "room-1"),
		testKeepRunningKey("demo", "avisi", "me@example.com", "playhouse-a", "room-2"),
		testKeepRunningKey("demo", "other-org", "staging", "playhouse-a", "room-3"),
		testKeepRunningKey("other", "avisi", "staging", "playhouse-a", "room-4"),
		"not json",
	}
	migrated, changed := MigrateKeepRunningUser(keys, "demo", "avisi", "staging", "me@example.com")
	want := []string{
		testKeepRunningKey("demo", "avisi", "me@example.com", "playhouse-a", "room-1"),
		keys[1],
		keys[2],
		keys[3],
		"not json",
	}
	if !changed || !reflect.DeepEqual(migrated, want) {
		t.Fatalf("changed=%v migrated=%v", changed, migrated)
	}
}

func TestMigrateKeepRunningUserIsOneOff(t *testing.T) {
	keys := []string{testKeepRunningKey("demo", "avisi", "staging", "playhouse-a", "room-1")}
	migrated, _ := MigrateKeepRunningUser(keys, "demo", "avisi", "staging", "me@example.com")
	again, changed := MigrateKeepRunningUser(migrated, "demo", "avisi", "staging", "me@example.com")
	if changed || !reflect.DeepEqual(again, migrated) {
		t.Fatalf("second run changed=%v keys=%v", changed, again)
	}
}

func TestMigrateKeepRunningUserDropsADuplicateOfAnExistingKey(t *testing.T) {
	existing := testKeepRunningKey("demo", "avisi", "me@example.com", "playhouse-a", "room-1")
	keys := []string{testKeepRunningKey("demo", "avisi", "staging", "playhouse-a", "room-1"), existing}
	migrated, changed := MigrateKeepRunningUser(keys, "demo", "avisi", "staging", "me@example.com")
	if !changed || !reflect.DeepEqual(migrated, []string{existing}) {
		t.Fatalf("changed=%v migrated=%v", changed, migrated)
	}
}

func TestMigrateKeepRunningUserNeedsBothNames(t *testing.T) {
	keys := []string{testKeepRunningKey("demo", "avisi", "staging", "playhouse-a", "room-1")}
	for _, names := range [][2]string{{"", "me@example.com"}, {"staging", ""}, {"staging", "staging"}} {
		if _, changed := MigrateKeepRunningUser(keys, "demo", "avisi", names[0], names[1]); changed {
			t.Fatalf("migrated with names %v", names)
		}
	}
}
