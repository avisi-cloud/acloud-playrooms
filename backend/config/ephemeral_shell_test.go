package config

import (
	"reflect"
	"testing"
)

func TestBuildEphemeralShellArguments(t *testing.T) {
	for _, test := range []struct {
		name        string
		value       EphemeralShellValue
		contextName string
		want        []string
	}{
		{"set in memory for all contexts", EphemeralShellInMemory, "", []string{"config", "ephemeral-shell", "true"}},
		{"set kubeconfig for all contexts", EphemeralShellKubeconfig, "", []string{"config", "ephemeral-shell", "false"}},
		{"reset for all contexts", EphemeralShellUnset, "", []string{"config", "ephemeral-shell", "--unset"}},
		{"set in memory for this context", EphemeralShellInMemory, "development", []string{"config", "ephemeral-shell", "true", "--context", "development"}},
		{"set kubeconfig for this context", EphemeralShellKubeconfig, "team dev", []string{"config", "ephemeral-shell", "false", "--context", "team dev"}},
		{"reset for this context", EphemeralShellUnset, "development", []string{"config", "ephemeral-shell", "--unset", "--context", "development"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := buildEphemeralShellArguments(test.value, test.contextName)
			if err != nil || !reflect.DeepEqual(got, test.want) {
				t.Fatalf("buildEphemeralShellArguments() = %v, %v, want %v", got, err, test.want)
			}
		})
	}
}

func TestBuildEphemeralShellArgumentsRejectsInvalidValue(t *testing.T) {
	for _, value := range []EphemeralShellValue{"", "--unset", "1"} {
		if arguments, err := buildEphemeralShellArguments(value, ""); err == nil || arguments != nil {
			t.Errorf("buildEphemeralShellArguments(%q) = %v, %v, want no arguments and an error", value, arguments, err)
		}
	}
}
