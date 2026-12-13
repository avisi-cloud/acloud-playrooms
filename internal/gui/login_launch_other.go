//go:build gui && !darwin

package gui

// Only macOS sends the launch Apple Event; elsewhere the argument is the only signal.
func watchForLoginItemLaunch() {
	onLoginItemLaunchChecked(false)
}
