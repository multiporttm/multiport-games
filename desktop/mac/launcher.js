#!/usr/bin/osascript -l JavaScript
// Multiport Games for Mac. Opens the site that is bundled INSIDE this app
// (Contents/Resources/site) in a native window, with a normal Mac menu bar.
// Runs through /usr/bin/osascript, which ships on every Mac: no Xcode needed.
// If the bundled files cannot be found, it falls back to the live website.

ObjC.import('Cocoa');
ObjC.import('WebKit');
ObjC.import('Foundation');

const LIVE = 'https://games.multiportllc.com/';

// Where are we? The script path is the last argument osascript was started with.
function findResources() {
  try {
    const args = ObjC.deepUnwrap($.NSProcessInfo.processInfo.arguments);
    for (let i = args.length - 1; i >= 0; i--) {
      const m = String(args[i]).match(/^(.*\.app)\/Contents\/MacOS\//);
      if (m) return m[1] + '/Contents/Resources';
    }
  } catch (e) {}
  return null;
}
const resources = findResources();
const siteDir = resources ? resources + '/site' : null;
const fm = $.NSFileManager.defaultManager;
const haveSite = !!siteDir && fm.fileExistsAtPath(siteDir + '/index.html');

const app = $.NSApplication.sharedApplication;
app.setActivationPolicy($.NSApplicationActivationPolicyRegular);

// ---- window ----
const screen = $.NSScreen.mainScreen.visibleFrame;
const width = Math.min(1280, screen.size.width - 80);
const height = Math.min(820, screen.size.height - 80);
const rect = $.NSMakeRect(screen.origin.x + (screen.size.width - width) / 2,
                          screen.origin.y + (screen.size.height - height) / 2, width, height);
const win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(
  rect,
  $.NSWindowStyleMaskTitled | $.NSWindowStyleMaskClosable | $.NSWindowStyleMaskMiniaturizable | $.NSWindowStyleMaskResizable,
  $.NSBackingStoreBuffered, false);
win.title = 'Multiport Games';
win.minSize = $.NSMakeSize(720, 480);

// ---- web view ----
const config = $.WKWebViewConfiguration.alloc.init;
if (haveSite) {
  // Let pages loaded from files read the other bundled files (language files, the AI finder index)
  // and call the live API.
  try { config.preferences.setValueForKey($.NSNumber.numberWithBool(true), 'allowFileAccessFromFileURLs'); } catch (e) {}
  try { config.setValueForKey($.NSNumber.numberWithBool(true), 'allowUniversalAccessFromFileURLs'); } catch (e) {}
  try {
    const shim = $.NSString.stringWithContentsOfFileEncodingError(resources + '/app-shim.js', $.NSUTF8StringEncoding, null);
    const script = $.WKUserScript.alloc.initWithSourceInjectionTimeForMainFrameOnly(
      shim, $.WKUserScriptInjectionTimeAtDocumentStart, false);
    config.userContentController.addUserScript(script);
  } catch (e) {}
}
const webView = $.WKWebView.alloc.initWithFrameConfiguration(rect, config);
webView.autoresizingMask = $.NSViewWidthSizable | $.NSViewHeightSizable;

if (haveSite) {
  webView.loadFileURLAllowingReadAccessToURL($.NSURL.fileURLWithPath(siteDir + '/index.html'), $.NSURL.fileURLWithPath(siteDir));
} else {
  webView.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(LIVE)));
}
win.contentView = webView;

// ---- menu bar ----
try {
  const item = (menu, title, action, key, mods) => {
    const it = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, action, key || '');
    if (mods) it.keyEquivalentModifierMask = mods;
    menu.addItem(it);
    return it;
  };
  const sep = (menu) => menu.addItem($.NSMenuItem.separatorItem);
  const top = (menuTitle, build) => {
    const holder = $.NSMenuItem.alloc.init;
    const menu = $.NSMenu.alloc.initWithTitle(menuTitle);
    build(menu);
    holder.submenu = menu;
    mainMenu.addItem(holder);
    return menu;
  };
  const mainMenu = $.NSMenu.alloc.init;
  top('Multiport Games', (m) => {
    item(m, 'About Multiport Games', 'orderFrontStandardAboutPanel:');
    sep(m);
    item(m, 'Hide Multiport Games', 'hide:', 'h');
    item(m, 'Hide Others', 'hideOtherApplications:', 'h', $.NSEventModifierFlagCommand | $.NSEventModifierFlagOption);
    sep(m);
    item(m, 'Quit Multiport Games', 'terminate:', 'q');
  });
  top('Edit', (m) => {
    item(m, 'Undo', 'undo:', 'z');
    item(m, 'Redo', 'redo:', 'z', $.NSEventModifierFlagCommand | $.NSEventModifierFlagShift);
    sep(m);
    item(m, 'Cut', 'cut:', 'x');
    item(m, 'Copy', 'copy:', 'c');
    item(m, 'Paste', 'paste:', 'v');
    item(m, 'Select All', 'selectAll:', 'a');
  });
  top('View', (m) => {
    item(m, 'Reload', 'reload:', 'r');
    item(m, 'Back', 'goBack:', '[');
    item(m, 'Forward', 'goForward:', ']');
    sep(m);
    item(m, 'Enter Full Screen', 'toggleFullScreen:', 'f', $.NSEventModifierFlagCommand | $.NSEventModifierFlagControl);
  });
  top('Window', (m) => {
    item(m, 'Minimize', 'performMiniaturize:', 'm');
    item(m, 'Zoom', 'performZoom:');
  });
  app.mainMenu = mainMenu;
} catch (e) {}

win.makeKeyAndOrderFront(null);
win.makeFirstResponder(webView);
app.activateIgnoringOtherApps(true);

// Quit when the window is closed
try {
  ObjC.registerSubclass({
    name: 'MPGAppDelegate',
    superclass: 'NSObject',
    protocols: ['NSApplicationDelegate'],
    methods: {
      'applicationShouldTerminateAfterLastWindowClosed:': {
        types: ['bool', ['id']],
        implementation: function (sender) { return true; },
      },
    },
  });
  app.delegate = $.MPGAppDelegate.alloc.init;
} catch (e) {}

app.run;
