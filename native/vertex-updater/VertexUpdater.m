#import <Cocoa/Cocoa.h>
#import <Sparkle/Sparkle.h>

// Loaded only by the packaged Electron main process, on the AppKit thread.
// Sparkle owns the download, signature verification, install-on-quit and UI.
static SPUStandardUpdaterController *controller;

typedef void (*VertexUpdateListener)(const char *status, const char *version);

@interface VertexUpdateObserver : NSObject <SPUUpdaterDelegate>
@property(nonatomic) VertexUpdateListener listener;
@property(nonatomic, copy) NSString *version;
@end

@implementation VertexUpdateObserver
- (void)reportOffer:(SPUUpdater *)updater {
    if (!self.version) return;
    self.listener(updater.canCheckForUpdates ? "available" : "downloading", self.version.UTF8String);
}

- (void)updater:(SPUUpdater *)updater didFindValidUpdate:(SUAppcastItem *)item {
    self.version = item.displayVersionString;
    [self reportOffer:updater];
}

// Sparkle disables manual checks during automatic downloads. Once it allows
// them again, the same action opens or focuses Sparkle's update window.
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(SPUUpdater *)updater
                        change:(NSDictionary *)change context:(void *)context {
    [self reportOffer:updater];
}

- (void)clearOfferWithStatus:(const char *)status {
    self.version = nil;
    self.listener(status, NULL);
}

- (void)updater:(SPUUpdater *)updater userDidMakeChoice:(SPUUserUpdateChoice)choice
      forUpdate:(SUAppcastItem *)item state:(SPUUserUpdateState *)state {
    if (choice == SPUUserUpdateChoiceSkip) [self clearOfferWithStatus:"up-to-date"];
}

- (void)updater:(SPUUpdater *)updater didFinishUpdateCycleForUpdateCheck:(SPUUpdateCheck)check
          error:(NSError *)error {
    if (error) [self clearOfferWithStatus:error.code == SUNoUpdateError ? "up-to-date" : "error"];
}
@end

// Sparkle holds its delegate weakly. Keep it for the controller's lifetime.
static VertexUpdateObserver *observer;

bool VertexStartUpdates(VertexUpdateListener listener) {
    if (![NSThread isMainThread] || !listener) return false;
    if (controller) return true;
    @autoreleasepool {
        VertexUpdateObserver *delegate = [VertexUpdateObserver new];
        delegate.listener = listener;
        SPUStandardUpdaterController *candidate =
            [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO
                                                         updaterDelegate:delegate
                                                      userDriverDelegate:nil];
        if (![candidate.updater startUpdater:NULL]) return false;
        controller = candidate;
        observer = delegate;
        [controller.updater addObserver:observer forKeyPath:@"canCheckForUpdates" options:0 context:NULL];
        return true;
    }
}

void VertexCheckUpdates(void) {
    static bool checkQueued = false;
    if (![NSThread isMainThread] || checkQueued || !controller) return;

    // Showing Sparkle can synchronously send Electron a window blur event.
    // Return from Koffi's alternate stack before AppKit calls back into V8.
    checkQueued = true;
    dispatch_async(dispatch_get_main_queue(), ^{
        checkQueued = false;
        if (!controller.updater.canCheckForUpdates) return;
        [controller checkForUpdates:nil];
    });
}
