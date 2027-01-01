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

// ---- updates ----
// The app is a copy of the site made at build time. "Update App" compares the build this copy came from with the latest
// release on GitHub and, if they differ, opens the download of the new disk image.
ObjC.import('stdlib');
const RELEASE_API = 'https://api.github.com/repos/multiporttm/multiport-games/releases/tags/mac-app';
const DOWNLOAD_URL = 'https://github.com/multiporttm/multiport-games/releases/download/mac-app/MultiportGames-Mac.dmg';

function readBuildInfo() {
  try {
    const txt = $.NSString.stringWithContentsOfFileEncodingError(resources + '/build-info.json', $.NSUTF8StringEncoding, null);
    return JSON.parse(ObjC.unwrap(txt));
  } catch (e) { return {}; }
}
function checkLatest() {            // returns { status: 'current' | 'available' | 'error', detail }
  try {
    const req = $.NSMutableURLRequest.requestWithURL($.NSURL.URLWithString(RELEASE_API));
    req.timeoutInterval = 15;
    req.setValueForHTTPHeaderField('application/vnd.github+json', 'Accept');
    req.setValueForHTTPHeaderField('MultiportGamesApp', 'User-Agent');
    const data = $.NSURLConnection.sendSynchronousRequestReturningResponseError(req, null, null);
    if (!data || data.isNil()) return { status: 'error', detail: 'Could not reach GitHub. Check your internet connection.' };
    const body = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding)));
    const m = String(body.body || '').match(/\b[0-9a-f]{40}\b/);
    if (!m) return { status: 'error', detail: 'The latest release could not be read.' };
    const mine = readBuildInfo().commit;
    return { status: mine && mine === m[0] ? 'current' : 'available', detail: m[0].slice(0, 7), published: body.published_at || '' };
  } catch (e) { return { status: 'error', detail: 'The update check failed: ' + e }; }
}
function showAlert(title, text, buttons) {       // returns the index of the clicked button
  const a = $.NSAlert.alloc.init;
  a.messageText = title; a.informativeText = text;
  buttons.forEach((b) => a.addButtonWithTitle(b));
  return Number(a.runModal) - 1000;
}
function updateApp() {
  const r = checkLatest();
  if (r.status === 'current') {
    showAlert('Multiport Games is up to date', 'You have the newest version of the app.', ['OK']);
  } else if (r.status === 'available') {
    const pick = showAlert('A new version is available',
      'Download it, open the disk image, drag Multiport Games into Applications, and choose Replace. The new version has the latest games.',
      ['Download Update', 'Not Now']);
    if (pick === 0) $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(DOWNLOAD_URL));
  } else {
    showAlert('Could not check for updates', r.detail, ['OK']);
  }
}
// Test hook used by the build workflow: MPG_UPDATE_CHECK=print prints the result and quits; =show opens the dialog.
const testMode = ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('MPG_UPDATE_CHECK')) || '';
if (testMode === 'print') {
  const r = checkLatest();
  $.NSFileHandle.fileHandleWithStandardOutput.writeData($.NSString.stringWithString('update-check: ' + JSON.stringify(r) + ' build=' + JSON.stringify(readBuildInfo()) + '\n').dataUsingEncoding($.NSUTF8StringEncoding));
  $.exit(0);
}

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
ObjC.registerSubclass({
  name: 'MPGMenuController',
  superclass: 'NSObject',
  methods: {
    'updateApp:': { types: ['void', ['id']], implementation: function (sender) { updateApp(); } },
  },
});
const menuController = $.MPGMenuController.alloc.init;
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
    const upd = item(m, 'Update App\u2026', 'updateApp:', 'u');
    try { upd.target = menuController; } catch (e) {}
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

if (testMode === 'show') updateApp();

app.run;
