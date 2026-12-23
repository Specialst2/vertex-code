#import <Cocoa/Cocoa.h>
#import <Sparkle/Sparkle.h>

// Loaded only by the packaged Electron main process, on the AppKit thread.
// Sparkle owns the download, signature verification, install-on-quit and UI.
static SPUStandardUpdaterController *controller;

bool VertexStartUpdates(void) {
    if (![NSThread isMainThread]) return false;
    if (controller) return true;
    @autoreleasepool {
        SPUStandardUpdaterController *candidate =
            [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO
                                                         updaterDelegate:nil
                                                      userDriverDelegate:nil];
        if (![candidate.updater startUpdater:NULL]) return false;
        controller = candidate;
        return true;
    }
}

void VertexCheckUpdates(void) {
    if ([NSThread isMainThread] && controller.updater.canCheckForUpdates) {
        [controller checkForUpdates:nil];
    }
}
