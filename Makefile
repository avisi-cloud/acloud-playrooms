-include .env.local

BINARY ?= acloud-playrooms
GORELEASER ?= goreleaser
LOCAL_ACLOUD ?= ../acloud/bin/acloud
LOCAL_ACLOUD_ABS := $(abspath $(LOCAL_ACLOUD))

# Releases pass the tag's version. Local builds use the latest release tag, or
# the version in build/config.yml without tags. Wails receives it so the app
# bundle and installer filename always agree.
TAG_VERSION := $(shell git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null | sed 's/^v//')
CONFIG_VERSION := $(shell awk -F':[[:space:]]*' '/^version:/ { gsub(/["[:space:]]/, "", $$2); print $$2; exit }' build/config.yml)
ifeq ($(strip $(VERSION)),)
VERSION := $(or $(TAG_VERSION),$(CONFIG_VERSION))
endif
COMMIT ?= $(shell git rev-parse HEAD)
BUILD_DATE ?= $(shell date -u +"%Y-%m-%dT%H:%M:%SZ")
BUILD_BY ?= make
LDFLAGS = -X main.version=$(VERSION) -X main.commit=$(COMMIT) -X main.date=$(BUILD_DATE) -X main.builtBy="$(BUILD_BY)"

# Flow tests and the acloud command check do not need Go or Wails tooling.
ifneq ($(filter-out e2e check-acloud-commands,$(or $(MAKECMDGOALS),build)),)
WAILS_VERSION := $(shell go list -m -f '{{.Version}}' github.com/wailsapp/wails/v3)
GOBIN_DIR := $(shell go env GOBIN)
ifeq ($(GOBIN_DIR),)
GOBIN_DIR := $(shell go env GOPATH)/bin
endif
WAILS3 := $(GOBIN_DIR)/wails3
export PATH := $(GOBIN_DIR):$(PATH)
endif

.DEFAULT_GOAL := build

# Also rebuild when wails3 was built with another Go than the repo's toolchain:
# its binding generator then warns about newer standard-library sources.
tools:
	@if [ ! -x "$(WAILS3)" ] || ! "$(WAILS3)" version 2>&1 | grep -Fq "$(WAILS_VERSION)" \
		|| ! go version "$(WAILS3)" | grep -Fq "$$(go env GOVERSION)"; then \
		go install github.com/wailsapp/wails/v3/cmd/wails3@$(WAILS_VERSION); \
	fi

dev: tools
	"$(WAILS3)" dev -config ./build/config.yml

# Like `dev`, with the Angular `dummy` configuration: the app window and the
# browser URL both show sample data instead of the live backend.
dev-dummy: tools
	FRONTEND_DEV_ARGS="--configuration dummy" "$(WAILS3)" dev -config ./build/config.yml

e2e:
	npm --prefix frontend run e2e

# Local only, CI has no acloud. Runs `acloud ... --help` and nothing else.
check-acloud-commands:
	node scripts/check-acloud-commands.mjs

dev-local: tools
	@if [ ! -f "$(LOCAL_ACLOUD_ABS)" ] || [ ! -x "$(LOCAL_ACLOUD_ABS)" ]; then \
		echo "Local acloud binary not found or not executable: $(LOCAL_ACLOUD_ABS)"; \
		echo "Build it first in your acloud checkout, or pass LOCAL_ACLOUD=<your-path-to-acloud>/bin/acloud"; \
		exit 1; \
	fi
	ACLOUD_BINARY="$(LOCAL_ACLOUD_ABS)" "$(WAILS3)" dev -config ./build/config.yml

build: tools
	"$(WAILS3)" task common:build:frontend BUILD_FLAGS="-tags gui"
	CGO_ENABLED=1 go build -tags production,gui -ldflags "$(LDFLAGS)" -o bin/$(BINARY) ./main
	@if [ "$$(go env GOOS)" = "darwin" ]; then \
		"$(WAILS3)" task darwin:create:app:bundle APP_NAME="Acloud Playrooms" BIN_DIR=bin SOURCE_BINARY=bin/$(BINARY) VERSION="$(VERSION)"; \
	fi

test:
	go test -race -tags gui . ./internal/... ./backend/... ./main

vet:
	go vet -tags gui . ./internal/... ./backend/... ./main

fmt:
	git ls-files -z '*.go' | xargs -0 gofmt -w

fmt-check:
	@unformatted="$$(git ls-files -z '*.go' | xargs -0 gofmt -l)"; \
	if [ -n "$$unformatted" ]; then \
		printf 'Run make fmt to format these Go files:\n%s\n' "$$unformatted"; \
		exit 1; \
	fi

check:
	$(MAKE) fmt-check
	npm --prefix frontend run check
	$(MAKE) vet test

package: tools
	"$(WAILS3)" task darwin:package:universal VERSION="$(VERSION)"
	lipo "bin/Acloud Playrooms.app/Contents/MacOS/Acloud Playrooms" -verify_arch arm64 x86_64
	codesign --verify --deep --strict "bin/Acloud Playrooms.app"

dmg: package
	bash scripts/package-dmg.sh "$(VERSION)"
	bash scripts/verify-dmg.sh "bin/acloud-playrooms_$(VERSION)_darwin_universal.dmg" "$(VERSION)"

release-snapshot:
	$(GORELEASER) release --snapshot --clean
	node scripts/generate-homebrew-cask.mjs
	bash scripts/verify-release.sh

# After changing build/appicon.icon. Needs macOS 26 and Xcode 26; see doc/RELEASING.md.
mac-icon-assets: tools
	"$(WAILS3)" task common:generate:mac-icon-assets

clean:
	-rm -rf bin node_modules frontend/node_modules frontend/dist frontend/.angular frontend/.vite frontend/coverage .angular .task icons.icns

.PHONY: tools dev dev-dummy e2e check-acloud-commands dev-local build test vet fmt fmt-check check package dmg release-snapshot mac-icon-assets clean
