//go:build gui && darwin

package gui

// #include <stdbool.h>
import "C"

// loginItemLaunchChecked is called from the Objective-C launch observer; cgo keeps exports apart from C definitions.
//
//export loginItemLaunchChecked
func loginItemLaunchChecked(launchedAsLoginItem C.bool) {
	onLoginItemLaunchChecked(bool(launchedAsLoginItem))
}
