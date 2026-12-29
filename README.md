# Mobile View: Responsive Device Emulator

A free, open-source, privacy-first mobile simulator and responsive tester for Chrome.

Open the current website or local development server in up to four live device viewports. Save code, reload the previews, switch devices quickly, compare the implementation with a local design, and capture annotated visuals when something needs discussion. There is no account, backend, subscription, telemetry, or automatic upload.

## Everyday workflow

1. Open the extension on the page you are developing.
2. Choose a device preset, recent device, favorite, custom viewport, or saved preset.
3. Keep the workspace open beside your editor and reload one or every preview after changes.
4. Focus a viewport or compare all selected screens in resizable columns.
5. Capture the active viewport or complete workspace, annotate it, and copy or download it for sharing.

Click **+** (Add device) and choose **Open floating preview** at the foot of the panel, then choose a device to place over the original page. You can search the full catalog even when your workspace already has four devices. Press Escape to return to the workspace. **Open floating preview** in a device's own menu moves that device over the page. You can also right-click the page or extension icon and choose **Add device to this page**, or **Add device on top of other apps**, to pick a device or add another one.

Drag the frame, or the dotted handle in the small tab above the screen, to move the preview. Hover over the device to reveal that tab, with its window button (keep the device on top of your other apps) and close ×, and the white resize bracket at the lower-left corner of the screen. The tab and bracket stay for about half a second after the pointer leaves the device, so they can be reached from any side. On a touchscreen, tap the frame to reveal both. Drag the bracket to resize the preview while keeping the page’s CSS viewport. With a keyboard, focus the frame to move it or tab to **Resize device** to change its size. Use the arrow keys and hold Shift for larger steps. Each preview starts at the current tab URL and scrolls and navigates independently.

## Devices

119 built-in devices, each with its CSS viewport, pixel ratio and an original device frame:

| Category | Presets | Examples |
|---|---:|---|
| iOS phones | 38 | iPhone 5 to iPhone 18 Pro Max, iPhone SE (3rd generation), iPhone Air, iPhone Duo (folded and unfolded) |
| Android phones | 49 | Galaxy S, A, Z Flip and Z Fold series, Pixel 5 to Pixel 11 Pro Fold, Motorola, Xiaomi, OnePlus, Zebra |
| Tablets | 10 | iPad mini, iPad Air, iPad Pro, Galaxy Tab, Surface Duo, Toughbook |
| Laptops | 12 | MacBook Air (M4), MacBook Pro (14″ and 16″ PROLED XDR with the camera pill), MacBook Neo, Surface Laptop, Dell Latitude, Lenovo IdeaPad at 125% scaling, Acer Chromebook 314 |
| Desktops | 3 | iMac 24, Studio Display, Dell 24-inch Full HD monitor |
| TVs | 1 | 55-inch 4K smart TV |
| Custom | 3 | Self-service kiosk, wall panel, Apple HomeView smart display |
| Watches | 3 | Apple Watch Series 12 (46mm and 42mm), Apple Watch Ultra 4 |

Phones and tablets rotate where the real device does, and you can add custom viewport sizes. Device names identify the screen sizes being simulated and belong to their owners. The frames are stylised illustrations, not product photos.

## Features

### Live responsive workspace

- Up to four live phone, tablet, laptop, desktop, watch, TV, kiosk, or custom viewports.
- One-click **All devices** view with separate category pages: iOS phones, Android phones, tablets, laptops, desktops, TVs, custom viewports, then watches. Only the selected category mounts and loads previews; switching categories releases the previous page and its pending requests. Returning to a category loads fresh previews. Each page lists the latest devices first. A slim strip lists the categories with their counts, loading progress with pause, Retry for incomplete previews, Fast or Gentle loading, and refresh-all, which restores every preview's starting page, fit zoom, and initial browser appearance. In a narrow window the strip becomes a bar along the top with a category menu. Devices stand in rows that fill the window, and one scroll down passes every device in the category. Each has its name and CSS width on a tab beside it; hovering a device shows its tools. The enlarged popup preserves the live page and grid position and can add the device to the workspace. Safari appearance, browser chrome on scroll, keyboard behavior, device/free view, and scroll/navigation sync use the same preview features as the workspace.
- Fast mode loads up to six device previews in parallel (three for local development servers, which answer over HTTP/1.1 with six connections per host) and starts the next one as soon as a page's HTML is ready, while that page's images and other resources keep loading. Previews share simultaneous website preparation. This avoids exhausting browser resources with hundreds of simultaneous script and stylesheet requests. Website and browser resources determine completion time. Load progress does not rerender unrelated previews, and preview geometry is measured in batches. Offscreen previews suspend browser-chrome color observation until they come into view. Pages near the viewport stay mounted, preserving in-progress loads and page state; pages that have been well outside it for a second are released and reload when scrolled back to, so a category never runs every page at once. Only visible previews participate in synchronized scrolling. Navigation sync also updates offscreen previews within the current category; switching categories carries the current URL when navigation sync is enabled. Returning to the selected-device workspace preserves its live previews. The All devices header offers a remembered Gentle loading mode (two loading slots, at least one second between starts) and pause/resume for pending loads. These controls apply to initial loading, refreshes, and synchronized navigation without remounting existing pages. Already-started requests continue when paused. A page whose HTML is not ready yet keeps its loading slot until it is, or until an explicit retry; retries replace the old document rather than adding more concurrent loads. The installed extension observes script and stylesheet resource errors from document start. A load event alone is not counted as success: resource errors and unverified loads stay marked incomplete, with per-preview reload and Retry incomplete previews controls. These checks cannot prove that every application feature has hydrated correctly. For CAPTCHA or sign-in, open the site in a normal tab, complete verification yourself, then retry an individual preview; some sites still reject embedded previews.
- If the page reloads while the in-page viewer is open (a development server's full reload, or F5), the viewer comes back by itself on the same site, with the All devices view on the same category and scroll position. Closing the viewer stops it returning.
- Each device card includes **Open in tab** for sites that require sign-in or verification. Site security checks can still appear; the extension does not bypass them.
- **Shared login, side by side:** previews load directly inside the existing website tab. Same-origin frames share its existing cookies and origin storage, including HttpOnly session cookies; no extension wrapper, cookie copying, separate device tabs, or debugger permission is needed. Cross-site previews still follow Chrome’s SameSite and storage-partitioning rules; a different origin cannot be promised the same login.
- **Guest session:** a device's menu has a **Guest session** switch. That device reloads signed out, with its own empty cookies and storage, next to devices that keep the tab's login, so the signed-in and signed-out views of a page sit side by side. Signing in inside a guest device (for example as a second user) stays in the guest session and never reaches the tab. The device's caption shows a **Guest** chip, and its device headers, language and identity are unchanged. It uses Chrome's `credentialless` iframes (Chrome 110 and later; the switch is hidden where they are missing) and needs no extra permission: no cookie is read, copied or rewritten. Every guest device on a page shares one guest session, and Chrome clears it when the page reloads or closes. Workspace devices only.
- **A floating preview on the page, or on top of every app:** the **Open floating preview** picker, and the device picker of the floating view itself, has a two-way switch: **On this page** or **On top of other apps**. The switch is remembered, so choosing a device is one click either way. On top, the device opens in its own always-on-top window, so it stays visible above your editor or any other app while you work; the window button in the small tab above a floating device moves that device there too. Each workspace device's own bar has both as one-click buttons for that device: **Open floating preview** (over this page) and **Keep on top of other windows**; either takes the device out of the workspace, which the floating view replaces (the extension icon brings the workspace back). The right-click menu on the page or the extension icon has **Add device to this page** and **Add device on top of other apps**; each opens the page's device picker set to that place, because Chrome opens the window only from a click on the page itself. The window holds the device and nothing else, on the viewer's usual background, and keeps the device's shape so nothing shows beside it. The page inside is live and keeps the tab's login, its device headers and identity. Closing the window, or using Chrome's back-to-tab button in its title bar, closes the device completely: it does not drop onto the page, and when it was the only device nothing of Mobile View is left on the page. Leaving the floating view closes the window. It uses Chrome's Document Picture-in-Picture (Chrome 116 and later) with no extra permission, so Chrome offers it only on HTTPS and localhost pages and shows one such window at a time; the switch and button are hidden elsewhere. Chrome closes the window when the tab itself reloads or navigates, and the device goes with it, so it has to be opened again after a full page reload (floating devices on the page still come back); hot reloading inside the device does not close it. Chrome's own title bar on the window cannot be removed, and a window narrower than 240 pixels is not allowed, so a very small device keeps some space beside it.
- **Per-device document and API headers:** each preview gets a tab-scoped declarative request rule with its device's browser headers (`src/domain/simulator/preview-rules.ts`, `preview-emulation.ts`): the User-Agent of the browser that device really runs, and every client hint it would send. iPhones get iOS Safari, iPads and Macs desktop Safari (no client hints); Android, Windows and ChromeOS get the viewer's Chrome on that platform with brands, mobile, platform, platform version, model (for example `Pixel 8`), architecture, bitness, full version list and form factor. A hidden Chrome fragment directive identifies viewer document loads, ordinary same-frame links, native GET/POST forms, script navigation through `location.href` / `assign` / `replace` and `navigation.navigate`, and page fetch/XHR requests (including cross-origin APIs). It preserves query strings, hash routes, body, credentials and request signals, and is not sent to the server. Ordinary reloads retain the directive, including after `pushState` / `replaceState`; viewer reload always reapplies it. Script navigation is tagged before its document request starts, preserves push/replace behavior, and yields to site cancellation and SPA interception. Requests constructed in the preview are tagged before Chrome creates their bodies, preserving native upload semantics, multipart boundaries, clones, signals, keepalive and streams. Public Request and navigation URLs hide the transport marker. No request is replayed to correct its headers.
- **The device in the page's scripts:** a document's marker also carries its device (`identityToken` in `preview-identity.ts`), so a script that runs before the page's own gives the preview `navigator.userAgent`, `appVersion`, `platform`, `vendor`, `maxTouchPoints`, `language(s)` and, for Chrome devices, `userAgentData` with matching high-entropy values; Safari devices have none. A page that lost the marker (a redirect that replaced the URL's hash) asks the viewer for it again, so the pages it opens next have it. The page itself and unrelated frames keep the browser's own identity.
- **Language per device:** **Language** in a device's menu picks the language that device asks for (`Accept-Language`, plus `navigator.language` and `navigator.languages`) and, with **Send screen density**, its `Sec-CH-DPR` and `Sec-CH-Viewport-Width`. The other devices keep theirs; the device's name tab shows a mark for a chosen language. **Compare all devices** opens one table of what every device sends next to this browser, with the full User-Agent and **Copy all as JSON**.
- **Problems:** a script in each preview records its script errors, unhandled promise rejections, console errors and warnings, and requests that fail: fetch and XHR with their status and the start of a text response, and images, scripts and stylesheets that do not load (`src/app/preview-problems.ts`). They are grouped and counted on the Problems button and the device's name tab; the button opens them with stack traces, response previews, a **Fix** prompt per row and **Fix all**. Each new page starts its list again.
- **Header coverage limitations:** foreign body-bearing `Request` objects, native images, scripts, styles, nested frames, workers, service-worker responses and cached responses are not guaranteed device headers. Same-URL document navigation, uncancellable navigation, and redirects that replace the fragment may lose the document marker; viewer reload reapplies it. Body-bearing `Request` objects created outside the preview’s hooks pass through unchanged to preserve upload semantics. String/URL fetch calls with `init.body` and XHR bodies are covered. Rendering remains Chrome, not Safari emulation: touch events, `pointer: coarse` and Safari layout are not emulated, and workers' and cross-origin frames' `navigator` keep the browser's identity. The header rules use existing host permissions and never rewrite cookies or the top-level page’s headers.
- A compact **Add device** picker with search, a device type filter, starred and recent devices, NEW tags, and one-click set buttons. It stays open in one place while devices are added or switched.
- Built-in and saved device presets with save, delete (built-in presets can be restored), and JSON import and export.
- Custom size creation, reuse, and deletion from the same picker.
- The workspace belongs to the devices: nothing sits above or below them. They stand on one floor, each as tall as the window allows, with a coloured tab beside it for its name and CSS width. The controls are a 44 px strip down the side, or a bar along the top in windows up to 760 px wide.
- Hovering a device or its name opens its tools in the gap beside it, never over its page: change device, rotate, zoom, reload, screenshot, pop out, a menu (open floating preview, language, open in tab, fix prompt, layout check, guest session, browser appearance, reorder), and remove. Click a name to enlarge that device. Drag a device by its frame or its name to move it; **Reset to fit** in its menu puts it back.
- **Hide controls** (F) leaves only the devices. The strip's tools also have one-key shortcuts, shown in their hover names.
- The interface uses its own bundled fonts (Sofia Sans and Sofia Sans Semi Condensed), scroll bars, menus and icons, so it looks the same in Chrome on Windows and macOS. Scripts those fonts do not cover, such as Chinese, Japanese, Korean, Arabic and Thai, use the system's fonts.
- **Expand** shows one device with previous/next stepping between your devices; **Focus mode** hides every control, with an All/One switch, device stepping, and zoom in a bar that appears near the bottom edge.
- Each device's menu steps to the previous or next device of the same type (for example, iPhone to iPhone) without opening the picker.
- Resizable device columns (double-click a handle to even them out), light and dark themes, and local session restoration.
- Reload-all control with clear loading feedback.
- **Reloads show the files as they are now.** Every preview page is checked with its server on each load. On a local site (`localhost`, `127.x`, private network addresses, and `.localhost`, `.local` and `.test` names) its stylesheets, scripts, images, fonts and media are checked too, so a reload after a build shows the rebuilt files, not a copy Chrome kept. Public sites keep Chrome's normal caching for those files.
- **Auto reload** (Settings, off until switched on, remembered across tabs): while the viewer is open on a local site, it asks the site about once a second for each previewed page and the same-origin stylesheets and scripts that page names, and reloads every device once the files have stopped changing, so a build written in several steps is shown once. A server that sends `ETag` or `Last-Modified` answers an unchanged file with an empty `304`; a file without them is compared by its content, less often the larger it is. Checks stop while the tab is hidden (unless a device is in its on-top window), during a screenshot, a video or flow recording or a flow replay, and when the viewer closes; a build made meanwhile is shown when they resume. Floating devices follow the same switch. Public sites are never asked, and a redirect is not followed.
- **What counts as a build:** a page that is a file on disk (it has a `Last-Modified` date) counts by its own content. A page the server writes for each request also changes with a cart, a login or a clock, so it is followed through the stylesheets and scripts it names and whether it answers at all, and is itself asked for only about every ten seconds. A file that differs on every check (a token, a new date on every request) stops counting, and counts again, shown once, when it has stayed the same for ten checks. A version or timestamp in a file's address (`site.css?t=…`) does not make it a different file. A page or file that stops or starts being served (404, 500) is shown; a proxy answering 502, 503 or 504 while its server restarts is waited out, and a server that is not running is asked every three seconds.

### Linked page review

- Optional synchronized page scrolling across previews.
- The active viewport initializes linked scrolling; refreshing another preview does not reset the group.
- Matching nested scroll containers are synchronized when the responsive layouts share the same structure.
- Supported clicks and form interactions are mirrored while linked scrolling is active.
- Optional navigation sync keeps matching previews on the same page.

### Responsive behavior

- Synchronize scrolling, supported interactions, and navigation across matching previews.
- Prepare a structured AI fix prompt with reproduction steps, constraints, device context, and verification requirements.

### Design comparison

- Drop, paste, or choose PNG, JPG, WebP, or SVG design references.
- Assign a separate reference to each viewport.
- Compare mode shows one device at a time, chosen from tabs that show which devices have a design.
- **Side by side** places the design next to the live page at the same size, optionally scrolling with the page.
- **Overlay** lays the design over the device screen at its own proportions, matching the screen width from the top, with opacity and a Difference blend to highlight mismatches. **Adjust design** starts on when the overlay opens: handles move it, resize it from a corner or stretch it from an edge, and a panel offers Fit width, Fit screen and Stretch presets plus the exact position and size in CSS pixels. Done or Escape turns it off so the page underneath is usable again.
- Mark a reference with the built-in annotation tools.
- References and overlay settings are stored locally so the workspace can resume later.

### Layout check: find what makes the page scroll sideways

- **Check layout** in the Problems panel measures every device in the workspace at once; a device's own menu checks that device alone. Nothing leaves the page: the preview bridge already running inside each frame measures the DOM and answers the viewer.
- It finds the outermost elements that cross the viewport's edge and make the page scroll sideways, including unbroken text that runs past its box. Subtrees that an ancestor clips sideways are not counted, and neither are fixed elements or pages that clip the viewport themselves. Each page lists at most 20 culprits.
- Each culprit is outlined and numbered on the device itself, in page pixels, so the marks scroll and reflow with the page, with a "+N px" pill at the edge it crosses and a hatched strip down that edge. The device's name tab carries the count, and its tools gain a shortcut to the panel.
- The docked panel lists each element once with every device it fails on and the overrun per device, widest first. Click a row to select it: the mark gets a ring and a label, and every affected device scrolls to it. N and P step through problems. Each row also shows the CSS rule **Caused by** it and its file, read from the page's own stylesheets inside the preview (`src/domain/layout-check/layout-cause.ts`); stylesheets from another site cannot be read from the page, and the page's stylesheets carry no line numbers. **Fix** on a row opens the fix prompt filled in with what is wrong, the expected behaviour, the selector, the affected devices, the rule and a "Layout check findings" section; **Fix all** puts every problem in one prompt; **Copy selector** copies a selected row's selector.
- With **Check again after each reload** on (it starts off), a device that reloads is measured again, so the marks follow your edits. The switch is remembered. A preview that cannot answer (blocked, or still loading) is listed as not checked.
- Measurements describe the page as loaded in each preview. Scroll position, animations and content that loads later can change the result.

### Compare before & after

- Open a device's menu and choose **Save the "before" picture**. Edit your page, then choose **See what changed** from the menu, or from the compare button that appears in the device's tools. The enlarged All devices popup offers the same controls.
- Each change is outlined, numbered and listed with a before → after crop of that spot. Click one to zoom in, or step through them with N and P. Switch between Changes, Slider, Before and After, choose how closely to look (Every pixel, Normal, Big changes), or use the "after" picture as the new "before".
- Pictures are stored locally in extension IndexedDB, separately for each URL (including query and fragment), device, orientation and viewport size. **All saved pictures** lists them by page with storage use, and deletes one or all. Storage is limited to 100 pictures and 64 MB; captures are limited to four million pixels.
- Comparisons capture the currently visible webpage viewport. Keep the whole preview visible and use the same scroll position; animations and live content can also show up as changes. If the window size or zoom changed, captures of the same shape are compared at the smaller size, where text edges can differ slightly; a different viewport shape needs a new "before" picture.
- The extension background worker captures and crops the tab, so the website's main thread does no image work. A bundled WebAssembly module (SIMD) compares pixels with a perceptual colour difference (YIQ, as pixelmatch does), ignores anti-aliasing differences at Normal and Big changes, groups changes into areas with exact pixel bounds and packs the overlay mask. Pictures stay on the device.

### Track changes

- **Track changes**, a switch at the bottom of the camera menu, compares every reload with the one before, on each device; the camera shows a dot while it is on. The device's status mark says **Watching** or "3 changes"; one click opens **What changed**, with each change in CSS terms ("Font size 44 → 36 px", "Moved up 40 px · by .hero-art") over the pixel comparison, and a **Fix prompt** that copies the list.
- **Compare with: Last reload | Pinned.** **Pin this version** keeps the current page as the one every later reload is compared with, until **Last reload** is chosen again. Pins are remembered per page and device.
- Its pictures are kept apart from saved "before" pictures, in the same local storage and limits. Like those pictures, it captures the tab: the tab must be in front, the device fully inside the window, and the viewer opened with a click on the extension (Chrome's activeTab). When a load cannot be pictured, the mark says **Paused**, with the reason on hover.

### Capture and communication

- The camera opens a short menu: a screenshot of the active device or of the whole workspace, each opening the annotation editor, and the **Track changes** switch.
- Capture the active viewport or complete multi-device workspace.
- Annotate with pen, rectangle, arrow, text, and crop tools.
- Copy the result to the clipboard or download it locally.
- Record the source tab when a short video explains the behavior better than a still image.
- Generate a structured fix prompt containing the URL, selected devices, dimensions, orientation, expected result, and actual result. The extension only prepares the text; it never sends it to an AI service.

### Reviews and feedback

- Both the review prompt and **Help and feedback** open the Chrome Web Store reviews page directly. Help also links to GitHub issues.
- After a minute of foreground previewing and five quiet seconds, the workspace can ask once per installation what feature you’d like. If a review is due, it goes first. Overlapping viewers and reloads share one visit, so the other invitation waits until a later visit. The GitHub button opens the feature-request form in a new tab.
- After three days, three sessions with at least one continuous minute of foreground testing qualify for a review request. One device is enough. Multi-device workspaces, All devices and floating previews also count. Requests appear in the workspace during a quiet pause, outside other dialogs and ongoing captures or recordings.
- At most two requests appear. A reminder requires 14 days and three more qualified sessions; **Don't ask again** permanently stops requests.
- Request, postponement, and Store-opening counts are visible in Help and stay on the device. Opening the Store starts a cooldown and does not confirm a submitted review.

## Privacy

- No accounts, analytics, telemetry, advertising, remote logging, or behavioral tracking.
- URLs, page content, screenshots, recordings, prompts, designs, presets, and settings are not sent to a backend.
- Preferences and resumable workspace state are stored only in browser-local extension storage.
- Screenshots and recordings are created only after an explicit user action, or on each reload while the user has Track changes switched on; they stay on the device.
- What a preview reports to the viewer (errors, failed requests and the start of their responses, CSS rules) is shown in the viewer only, kept in memory while it is open, and never stored or sent anywhere.
- Clipboard and download access are used only when the user chooses those actions.
- Auto reload asks only the local site being previewed, for the files that site already serves to the browser. Nothing it reads is stored or sent anywhere else.

Read the complete [privacy policy](https://edisonaugusthy.github.io/multi-device-viewer/privacy/).

## Limitations

- Browser-internal pages and some restricted sites cannot be previewed.
- Header rules allow many sites to load in subframes, but applications can still block embedding through runtime logic or authentication behavior.
- Responsive viewport simulation is a development aid, not a replacement for final testing on physical devices and target browsers.
- Linked scrolling works best when responsive layouts retain corresponding page or container structure.
- Auto reload follows a page and the stylesheets and scripts named in its HTML. Files reached only through those (imported modules, `@import`, images, fonts) are not followed, though any reload loads them fresh on a local site. An edit to a template the server renders for each request is not seen unless a stylesheet or script changes with it. It does not follow a preview that has moved to a different origin than the tab, or a page that redirects. A file that changes by itself now and then (a script with the time in it) reloads the devices each time. Each check requests the previewed page's address again with the tab's login, as a reload would, so it is best switched off on an address that does something when opened.
- Fresh files on a local site cover stylesheets, scripts, images, fonts and media. Data a page requests itself (`fetch`, XHR) keeps Chrome's normal caching, and a site's own service worker can still serve its saved copies.
- The always-on-top window needs an HTTPS or localhost page and closes when its tab reloads. A guest session lasts only until the page reloads or closes.

## Development

The device frame images are private and are not in this repository. To build or preview with real frames, place them in Git-ignored `internal/artwork/mockups/`. Without them, run `npm run stand-in:mockups` once: it writes plain stand-in frames with the same screen geometry, which is what CI uses.

```bash
npm install
npm run dev
```

Load `.output/chrome-mv3/` as an unpacked extension from `chrome://extensions`.

For the standalone simulator UI preview:

```bash
npm run dev:preview
```

Then open [http://localhost:5173/](http://localhost:5173/). Extension-only capture, recording, tab, and overlay behavior is unavailable in this standalone preview.

The extension injects a small loader (`entrypoints/content.ts`, about 5 KB) only when the user opens it, using the existing scripting permission. The loader imports the viewer (`viewer.js`, built from `src/app/viewer-mount.ts`) from the extension package; it shares React and the app code with the simulator page instead of bundling a second copy. Ordinary browsing tabs receive only the lightweight preview bridge (`entrypoints/preview-bridge.content.ts`), which does no preview work outside named device frames. Keep React, viewer styles, device catalogs, and translations out of the iframe bridge so each preview does not load the entire application. Browser-chrome color sampling shares style reads within each sample and is limited to ten scheduled samples per second. It stops for hidden tabs, the workspace behind the gallery, and devices without mobile chrome. These limits apply to extension work; live previews still run the website’s own scripts.

## Quality checks and build

```bash
npm run compile
npm test
npm run build
npm run zip
npm run test:e2e
npm run test:extension   # the extension smoke test, then scripts/check-session-windows.mjs (guest session, always-on-top window), scripts/check-auto-reload.mjs (a rebuilt local site) and scripts/check-plain-http.mjs (a site without https)
npm run validate:chrome-zip -- .output/multi-device-viewer-0.5.4-chrome.zip
```

The production Chrome extension and zip are written to `.output/`.

Development, build, zip, and unit-test commands compile `src/domain/visual-regression/pixel-diff.wat` into `public/wasm/pixel-diff.wasm` using the development-only `wabt` dependency. Run `npm run build:wasm` to regenerate it separately. The extension CSP permits local WASM compilation with `wasm-unsafe-eval`; JavaScript evaluation and remote code remain disallowed.

## Website

The product site in `website/` is rendered by `scripts/site/build.mjs` into `dist-site/`. It shows the real device frames, so it is built on the owner's machine and published to the `gh-pages` branch, which GitHub Pages serves.

```bash
npm run dev:site           # build, then serve at http://localhost:4321/multi-device-viewer/
npm run deploy:site        # refresh store data, build, validate and publish to gh-pages
```

- Pages use clean URLs (`/privacy/`, `/guides/<slug>/`); old `.html` addresses redirect.
- The homepage is translated into every store language from `website/i18n/<locale>.json`; guides and legal pages are English.
- Guide and changelog text lives in `website/content/`.
- The devices use the extension's own frame art and screen geometry from `src/domain/device/device-art-frames.ts`. Their pages are the sample pictures in `website/public/screenshots/`. The device chart is drawn from the extension's catalog, and the build stops if `deviceCount` in `website/src/config.mjs` no longer matches it.
- Publishing refreshes `website/public/data/store.json` from the Chrome Web Store; the page also re-reads it in the browser. If the store cannot be reached, the last saved data is kept.
- To move to a custom domain, set `SITE_ORIGIN` and `SITE_BASE` (for example `https://example.com` and `/`) for the build and add a `CNAME` file to `website/public/`.

## Release process

Chrome Web Store packages are uploaded manually. Before release:

1. Update the version in `package.json` and `wxt.config.ts`.
2. For an announced release, set `CURRENT_RELEASE_NOTES` in `src/app/release-notes.ts` and translate the entries. Set it to `null` for a silent update. Update the first-run tour when adding a feature.
3. Run every quality check and validate the generated zip.
4. Review the store listing copy and the privacy policy.
5. Upload the validated package to the Chrome Web Store.

Fresh installations see the welcome guide. An update with release notes shows them once to existing installations.

## Open source

The source code is licensed under the [MIT License](LICENSE). Issues and contributions are welcome.

Device frame images, brand icons and store and website imagery are covered by the separate [Artwork License](ARTWORK-LICENSE.txt). Reuse requires prior written permission, except for normal use of Mobile View and sharing captures of your own work as described in that license. Third-party rights and earlier permissions are unaffected. The device frame images, their drawings and the tools that produce them are not published; the repository contains only the MIT-licensed screen geometry the extension needs.
