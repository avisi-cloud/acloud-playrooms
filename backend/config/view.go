package config

import (
	"context"
	"errors"
	"io"
	"strings"

	"github.com/avisi-cloud/acloud-playrooms/backend/cli"
	"gopkg.in/yaml.v3"
)

func View(ctx context.Context) (string, error) {
	// The CLI always prints YAML for config view.
	arguments := cli.NewCommandArguments("config", "view").Build()
	result, err := cli.Run(ctx, arguments, cli.Options{})
	if err != nil {
		var exitError *cli.ExitError
		if errors.As(err, &exitError) {
			return "", errors.New("acloud config view failed")
		}
		return "", err
	}
	if err := result.ValidateOutput(); err != nil {
		return "", err
	}
	return safeConfigView(cli.RedactText(result.Stdout, arguments))
}

func safeConfigView(output string) (string, error) {
	decoder := yaml.NewDecoder(strings.NewReader(output))
	var config, extra yaml.Node
	if err := decoder.Decode(&config); err != nil || len(config.Content) != 1 ||
		config.Content[0].Kind != yaml.MappingNode || decoder.Decode(&extra) != io.EOF {
		return "", errors.New("acloud config view did not return a YAML configuration")
	}
	if hasUnmaskedCredentials(&config) {
		return "", errors.New("acloud config view returned unmasked credentials")
	}
	return strings.TrimRight(output, "\r\n"), nil
}

func hasUnmaskedCredentials(node *yaml.Node) bool {
	if node.Kind == yaml.MappingNode {
		for i := 0; i < len(node.Content); i += 2 {
			switch node.Content[i].Value {
			case "access-token", "refresh-token", "client-secret", "token":
				value := node.Content[i+1]
				if value.Kind != yaml.ScalarNode || (value.Value != "" && value.Value != "<omitted>") {
					return true
				}
			}
		}
	}
	for _, child := range node.Content {
		if hasUnmaskedCredentials(child) {
			return true
		}
	}
	return false
}
