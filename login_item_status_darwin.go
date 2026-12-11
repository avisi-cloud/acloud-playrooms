//go:build gui && darwin

package gui

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework ServiceManagement
#import <ServiceManagement/ServiceManagement.h>
#include <stdbool.h>

// Wails reports "requires approval" as not enabled, so the status is read here.
static bool loginItemRequiresApprovalStatus(void) {
	if (@available(macOS 13.0, *)) {
		return [[SMAppService mainAppService] status] == SMAppServiceStatusRequiresApproval;
	}
	return false;
}
*/
import "C"

func systemLoginItemRequiresApproval() bool {
	return bool(C.loginItemRequiresApprovalStatus())
}
