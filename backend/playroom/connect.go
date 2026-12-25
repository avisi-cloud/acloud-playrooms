package playroom

import (
	"fmt"
	"net"
	"strconv"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"github.com/avisi-cloud/acloud-playrooms/backend/terminal"
)

// ConnectInput is what the GUI sends for `acloud playroom connect`.
type ConnectInput struct {
	Name         string
	Playhouse    string
	User         string
	ForwardAgent bool
	// Via picks the connection path; blank uses the room's own exposure.
	Via          Exposure
	ForceInstall bool
	// Forwards open local ports through the SSH session, `-L`, while it stays open.
	Forwards []LocalForward

	// Terminal picks the emulator to open. Not a CLI flag.
	Terminal string
}

// LocalForward is one `ssh -L`: a port on this machine reaching a port inside
// the playroom. Plain integers, so no free-form ssh argument can get through.
type LocalForward struct {
	LocalPort  int
	RemotePort int
}

const (
	lowestForwardPort  = 1
	highestForwardPort = 65535
)

// validateForwards refuses what ssh would reject or what could shadow another forward.
func validateForwards(forwards []LocalForward) error {
	seenLocalPorts := map[int]bool{}
	for _, forward := range forwards {
		if err := validateForwardPort("local", forward.LocalPort); err != nil {
			return err
		}
		if err := validateForwardPort("playroom", forward.RemotePort); err != nil {
			return err
		}
		if seenLocalPorts[forward.LocalPort] {
			return fmt.Errorf("local port %d is forwarded twice", forward.LocalPort)
		}
		seenLocalPorts[forward.LocalPort] = true
	}
	return nil
}

func validateForwardPort(side string, port int) error {
	if port < lowestForwardPort || port > highestForwardPort {
		return fmt.Errorf("%s port %d is not between %d and %d", side, port, lowestForwardPort, highestForwardPort)
	}
	return nil
}

// BusyLocalPorts returns the given ports that something on this machine already
// listens on, so the GUI can warn before ssh fails to bind them. It tries to
// listen on 127.0.0.1, which is where `ssh -L` binds, and closes at once.
func BusyLocalPorts(ports []int) ([]int, error) {
	busy := []int{}
	for _, port := range ports {
		if err := validateForwardPort("local", port); err != nil {
			return nil, err
		}
		listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
		if err != nil {
			busy = append(busy, port)
			continue
		}
		_ = listener.Close()
	}
	return busy, nil
}

// Connect opens the user's terminal running `acloud playroom connect`, which is
// an interactive SSH session and so needs a real TTY.
func Connect(input ConnectInput) error {
	if err := input.Via.Validate(); err != nil {
		return err
	}
	if err := validateForwards(input.Forwards); err != nil {
		return err
	}
	return terminal.Open(terminal.Emulator(input.Terminal), buildConnectArguments(input))
}

func buildConnectArguments(input ConnectInput) []string {
	arguments := cli.NewCommandArguments("playroom", "connect").Positional(input.Name).
		Str("--playhouse", input.Playhouse).
		Str("--user", input.User).
		// forward-agent can default to true, so presence alone cannot express off.
		Explicit("--forward-agent", input.ForwardAgent).
		Str("--via", string(input.Via)).
		Flag("--force-install", input.ForceInstall)
	// Everything after `--` goes to ssh, so it is only ever built from integers.
	if len(input.Forwards) > 0 {
		arguments.Add("--")
		for _, forward := range input.Forwards {
			arguments.Add("-L", strconv.Itoa(forward.LocalPort)+":localhost:"+strconv.Itoa(forward.RemotePort))
		}
	}
	return arguments.Build()
}
