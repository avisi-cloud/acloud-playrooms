package main

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestStatusDotsHaveTheMenuBitmapGeometryAndColors(t *testing.T) {
	for _, status := range statusColors {
		t.Run(status.tone, func(t *testing.T) {
			dot := statusDot(status.color)
			if dot.Bounds().Dx() != 32 || dot.Bounds().Dy() != 32 {
				t.Fatalf("bounds = %v", dot.Bounds())
			}
			if got := dot.NRGBAAt(16, 16); got != status.color {
				t.Fatalf("center = %v, want %v", got, status.color)
			}
			partialPixels := 0
			for y := range 32 {
				for x := range 32 {
					pixel := dot.NRGBAAt(x, y)
					if (x < 7 || x >= 25 || y < 7 || y >= 25) && pixel.A != 0 {
						t.Fatalf("paint outside centered 18 px circle at %d,%d", x, y)
					}
					if pixel.A > 0 && pixel.A < 255 {
						partialPixels++
					}
					if pixel != dot.NRGBAAt(31-x, y) || pixel != dot.NRGBAAt(x, 31-y) {
						t.Fatalf("asymmetric circle at %d,%d", x, y)
					}
				}
			}
			if partialPixels == 0 || dot.NRGBAAt(7, 16).A == 0 || dot.NRGBAAt(24, 16).A == 0 {
				t.Fatal("expected anti-aliased edges spanning 18 px")
			}
		})
	}
}

func TestWriteStatusDotIncludesDensityAndPreservesExistingFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "dot.png")
	fill := color.NRGBA{52, 199, 89, 255}
	if err := writeStatusDot(path, fill); err != nil {
		t.Fatal(err)
	}
	contents, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	decoded, err := png.Decode(bytes.NewReader(contents))
	if err != nil {
		t.Fatal(err)
	}
	if got := color.NRGBAModel.Convert(decoded.At(16, 16)); got != fill {
		t.Fatalf("decoded center = %v", got)
	}
	density := contents[33:54]
	if string(density[4:8]) != "pHYs" || binary.BigEndian.Uint32(density[:4]) != 9 ||
		binary.BigEndian.Uint32(density[8:12]) != 5669 ||
		binary.BigEndian.Uint32(density[12:16]) != 5669 || density[16] != 1 ||
		binary.BigEndian.Uint32(density[17:]) != crc32.ChecksumIEEE(density[4:17]) {
		t.Fatalf("incorrect 144 dpi pHYs chunk: %x", density)
	}
	if err := writeStatusDot(path, fill); err != nil {
		t.Fatalf("identical output: %v", err)
	}
	if err := writeStatusDot(path, color.NRGBA{255, 59, 48, 255}); err == nil {
		t.Fatal("expected refusal to overwrite a different PNG")
	}
	preserved, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(preserved, contents) {
		t.Fatal("existing PNG changed")
	}
}
