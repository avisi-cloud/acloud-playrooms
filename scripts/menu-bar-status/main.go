package main

import (
	"bytes"
	"encoding/binary"
	"flag"
	"fmt"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"log"
	"os"
	"path/filepath"
)

const (
	imageSize      = 32
	circleDiameter = 18
	samplesPerAxis = 16
	pixelsPerMeter = 5669 // 144 dpi, rounded to the PNG integer unit.
)

var statusColors = []struct {
	tone  string
	color color.NRGBA
}{
	{"ok", color.NRGBA{52, 199, 89, 255}},     // systemGreen
	{"busy", color.NRGBA{0, 122, 255, 255}},   // systemBlue
	{"warn", color.NRGBA{255, 149, 0, 255}},   // systemOrange
	{"idle", color.NRGBA{142, 142, 147, 255}}, // systemGray
	{"bad", color.NRGBA{255, 59, 48, 255}},    // systemRed
}

func main() {
	outputDirectory := flag.String("output-dir", "", "existing directory for generated status PNGs")
	flag.Parse()
	if *outputDirectory == "" {
		log.Fatal("pass -output-dir; generate outside assets before comparing the files")
	}
	for _, status := range statusColors {
		path := filepath.Join(*outputDirectory, "menu-bar-status-"+status.tone+".png")
		if err := writeStatusDot(path, status.color); err != nil {
			log.Fatal(err)
		}
	}
}

func statusDot(fill color.NRGBA) *image.NRGBA {
	dot := image.NewNRGBA(image.Rect(0, 0, imageSize, imageSize))
	const radius = float64(circleDiameter) / 2
	for y := range imageSize {
		for x := range imageSize {
			covered := 0
			for sampleY := range samplesPerAxis {
				for sampleX := range samplesPerAxis {
					dx := float64(x) + (float64(sampleX)+0.5)/samplesPerAxis - imageSize/2
					dy := float64(y) + (float64(sampleY)+0.5)/samplesPerAxis - imageSize/2
					if dx*dx+dy*dy <= radius*radius {
						covered++
					}
				}
			}
			if covered > 0 {
				pixel := fill
				pixel.A = uint8((covered*255 + samplesPerAxis*samplesPerAxis/2) / (samplesPerAxis * samplesPerAxis))
				dot.SetNRGBA(x, y, pixel)
			}
		}
	}
	return dot
}

func writeStatusDot(path string, fill color.NRGBA) error {
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, statusDot(fill)); err != nil {
		return err
	}
	var density [21]byte
	binary.BigEndian.PutUint32(density[:4], 9)
	copy(density[4:8], "pHYs")
	binary.BigEndian.PutUint32(density[8:12], pixelsPerMeter)
	binary.BigEndian.PutUint32(density[12:16], pixelsPerMeter)
	density[16] = 1
	binary.BigEndian.PutUint32(density[17:], crc32.ChecksumIEEE(density[4:17]))
	const afterHeader = 33
	contents := append([]byte{}, encoded.Bytes()[:afterHeader]...)
	contents = append(contents, density[:]...)
	contents = append(contents, encoded.Bytes()[afterHeader:]...)
	if existing, err := os.ReadFile(path); err == nil {
		if bytes.Equal(existing, contents) {
			return nil
		}
		return fmt.Errorf("refusing to overwrite different PNG: %s", path)
	} else if !os.IsNotExist(err) {
		return err
	}
	return os.WriteFile(path, contents, 0o644)
}
