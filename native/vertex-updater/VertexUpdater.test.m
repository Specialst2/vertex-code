// Exercise the bridge on the real main queue without opening a window or fetching a feed.
#import "VertexUpdater.m"

@interface TestController : NSObject
@property(nonatomic) BOOL canCheckForUpdates;
@property(nonatomic) NSUInteger checks;
@end

@implementation TestController
- (instancetype)updater { return self; }
- (void)checkForUpdates:(id)sender {
    NSCAssert([NSThread isMainThread], @"Sparkle must run on the main thread");
    self.checks++;
}
@end

static void drainMainQueue(void) {
    dispatch_async(dispatch_get_main_queue(), ^{ CFRunLoopStop(CFRunLoopGetMain()); });
    SInt32 result = CFRunLoopRunInMode(kCFRunLoopDefaultMode, 2, false);
    NSCAssert(result == kCFRunLoopRunStopped, @"Main queue timed out");
}

int main(void) {
    @autoreleasepool {
        TestController *test = [TestController new];
        controller = (id)test;
        test.canCheckForUpdates = YES;
        VertexCheckUpdates();
        VertexCheckUpdates();
        NSCAssert(test.checks == 0, @"Do not open a window on the caller's stack");
        drainMainQueue();
        NSCAssert(test.checks == 1, @"Repeated requests should present once");

        VertexCheckUpdates();
        test.canCheckForUpdates = NO;
        drainMainQueue();
        NSCAssert(test.checks == 1, @"Respect a background download that just started");

        test.canCheckForUpdates = YES;
        VertexCheckUpdates();
        drainMainQueue();
        NSCAssert(test.checks == 2, @"A later request can refocus the update window");
    }
    return 0;
}
