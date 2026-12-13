# Menu bar status dots

From the repository root, generate into a separate existing directory:

```sh
mkdir -p /tmp/acloud-menu-bar-status
go run ./scripts/menu-bar-status -output-dir /tmp/acloud-menu-bar-status
go test ./scripts/menu-bar-status
```

The standard-library Go program writes transparent 32×32 px PNGs with a centered,
18 px filled circle. A 16×16 sample grid per pixel smooths the edge. The PNG `pHYs`
chunk sets 144 dpi (5669 pixels per metre), making the bitmap 16 pt in macOS menus.

The fixed sRGB colours match the existing assets: systemGreen (`#34c759`) for
ok, systemBlue (`#007aff`) for busy, systemOrange (`#ff9500`) for warn,
systemGray (`#8e8e93`) for idle and systemRed (`#ff3b30`) for bad. They are
coloured bitmaps, so they keep these colours in both menu appearances.

Compare the generated files with `internal/gui/assets/menu-bar-status-*.png` before considering
any replacement. PNG encoding or edge sampling may differ from the original
generator; byte-identical output is not assumed. This addition leaves the shipped
PNGs untouched. The generator refuses to overwrite an existing file with different
bytes, including when its output directory is `internal/gui/assets`.
