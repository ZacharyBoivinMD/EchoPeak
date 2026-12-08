// Echo Peak — native macOS wrapper around the web game in ../web.
// Built by build.sh with clang; no Xcode project needed.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface AppDelegate : NSObject <NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler>
@property (strong) NSWindow *window;
@property (strong) WKWebView *webView;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    [self buildMenu];

    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    config.websiteDataStore = [WKWebsiteDataStore defaultDataStore];   // keeps stats/streaks between launches
    [config.userContentController addScriptMessageHandler:self name:@"copy"];

    self.webView = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:config];
    self.webView.UIDelegate = self;
    self.webView.navigationDelegate = self;
    [self.webView setValue:@NO forKey:@"drawsBackground"];

    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1440, 900)
                                              styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                                        NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
                                                backing:NSBackingStoreBuffered defer:NO];
    self.window.title = @"Echo Peak";
    self.window.titlebarAppearsTransparent = YES;
    self.window.backgroundColor = [NSColor colorWithRed:0.027 green:0.035 blue:0.047 alpha:1];
    self.window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    self.window.minSize = NSMakeSize(1100, 700);
    self.window.contentView = self.webView;
    self.window.frameAutosaveName = @"EchoPeakMain";
    if (![self.window setFrameUsingName:@"EchoPeakMain"]) {
        NSRect s = NSScreen.mainScreen.visibleFrame;
        CGFloat w = MIN(1440, s.size.width * 0.92), h = MIN(900, s.size.height * 0.92);
        [self.window setFrame:NSMakeRect(NSMidX(s) - w / 2, NSMidY(s) - h / 2, w, h) display:YES];
    }
    [self.window makeKeyAndOrderFront:nil];

    [self loadGame];
    [NSApp activateIgnoringOtherApps:YES];
}

- (void)loadGame {
    NSURL *web = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"web"];
    NSURL *index = [web URLByAppendingPathComponent:@"index.html"];
    if (![NSFileManager.defaultManager fileExistsAtPath:index.path]) {
        [self.webView loadHTMLString:@"<body style='background:#07090c;color:#fff;font:16px -apple-system;padding:40px'>Game files are missing from the app bundle.</body>" baseURL:nil];
        return;
    }
    [self.webView loadFileURL:index allowingReadAccessToURL:web];
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { return YES; }

// "Copy result" button -> system clipboard.
- (void)userContentController:(WKUserContentController *)ucc didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.name isEqualToString:@"copy"] || ![message.body isKindOfClass:NSString.class]) return;
    [NSPasteboard.generalPasteboard clearContents];
    [NSPasteboard.generalPasteboard setString:message.body forType:NSPasteboardTypeString];
}

// JavaScript alert() / confirm() -> native sheets (WKWebView ignores them otherwise).
- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))done {
    NSAlert *a = [NSAlert new]; a.messageText = message; [a addButtonWithTitle:@"OK"];
    [a beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse r) { done(); }];
}
- (void)webView:(WKWebView *)webView runJavaScriptConfirmPanelWithMessage:(NSString *)message
    initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(BOOL))done {
    NSAlert *a = [NSAlert new]; a.messageText = message;
    [a addButtonWithTitle:@"OK"]; [a addButtonWithTitle:@"Cancel"];
    [a beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse r) { done(r == NSAlertFirstButtonReturn); }];
}

// Open web links (if any are added later) in the default browser.
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSString *scheme = action.request.URL.scheme;
    if ([scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"]) {
        [NSWorkspace.sharedWorkspace openURL:action.request.URL];
        decide(WKNavigationActionPolicyCancel);
    } else {
        decide(WKNavigationActionPolicyAllow);
    }
}

- (void)reloadGame:(id)sender { [self loadGame]; }
- (void)toggleFull:(id)sender { [self.window toggleFullScreen:sender]; }

- (void)buildMenu {
    NSMenu *main = [NSMenu new];

    NSMenuItem *appItem = [NSMenuItem new]; [main addItem:appItem];
    NSMenu *appMenu = [NSMenu new];
    [appMenu addItemWithTitle:@"About Echo Peak" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
    [appMenu addItem:NSMenuItem.separatorItem];
    [appMenu addItemWithTitle:@"Hide Echo Peak" action:@selector(hide:) keyEquivalent:@"h"];
    [appMenu addItem:NSMenuItem.separatorItem];
    [appMenu addItemWithTitle:@"Quit Echo Peak" action:@selector(terminate:) keyEquivalent:@"q"];
    appItem.submenu = appMenu;

    NSMenuItem *editItem = [NSMenuItem new]; [main addItem:editItem];
    NSMenu *edit = [[NSMenu alloc] initWithTitle:@"Edit"];
    [edit addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
    [edit addItemWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"Z"];
    [edit addItem:NSMenuItem.separatorItem];
    [edit addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
    [edit addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
    [edit addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [edit addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    editItem.submenu = edit;

    NSMenuItem *viewItem = [NSMenuItem new]; [main addItem:viewItem];
    NSMenu *view = [[NSMenu alloc] initWithTitle:@"View"];
    [view addItemWithTitle:@"Reload" action:@selector(reloadGame:) keyEquivalent:@"r"];
    NSMenuItem *fs = [view addItemWithTitle:@"Toggle Full Screen" action:@selector(toggleFull:) keyEquivalent:@"f"];
    fs.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagControl;
    viewItem.submenu = view;

    NSMenuItem *winItem = [NSMenuItem new]; [main addItem:winItem];
    NSMenu *win = [[NSMenu alloc] initWithTitle:@"Window"];
    [win addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
    [win addItemWithTitle:@"Close" action:@selector(performClose:) keyEquivalent:@"w"];
    winItem.submenu = win;
    NSApp.windowsMenu = win;

    NSApp.mainMenu = main;
}
@end

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSApplication *app = NSApplication.sharedApplication;
        AppDelegate *delegate = [AppDelegate new];
        app.delegate = delegate;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        [app run];
    }
    return 0;
}
