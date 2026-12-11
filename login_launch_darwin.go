//go:build gui && darwin

package gui

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>
#include <stdbool.h>

extern void loginItemLaunchChecked(bool launchedAsLoginItem);

// The launch Apple Event is only current while AppKit posts the finish-launching notification.
static void observeLaunchAppleEvent(void) {
	@autoreleasepool {
		[[NSNotificationCenter defaultCenter]
			addObserverForName:NSApplicationDidFinishLaunchingNotification
			object:nil
			queue:nil
			usingBlock:^(NSNotification *notification) {
				NSAppleEventDescriptor *event = [[NSAppleEventManager sharedAppleEventManager] currentAppleEvent];
				bool launchedAsLoginItem = event != nil
					&& [event eventID] == kAEOpenApplication
					&& [[event paramDescriptorForKeyword:keyAEPropData] enumCodeValue] == keyAELaunchedAsLogInItem;
				loginItemLaunchChecked(launchedAsLoginItem);
			}];
	}
}
*/
import "C"

// watchForLoginItemLaunch must run before app.Run, so the observer sees the launch notification.
func watchForLoginItemLaunch() {
	C.observeLaunchAppleEvent()
}
