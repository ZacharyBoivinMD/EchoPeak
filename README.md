# Echo Peak

**The point-of-care ultrasound climb.** Five prompts a day, 30 seconds each. Name one thing — any correct answer climbs the mountain, and the rarer your answer, the higher you scan. Answer within 15 seconds for full points; after that the points fall the longer you take. Every accepted answer is revealed in the summit report at the end. Only a run of zebras reaches the 5,000 m summit.

No repeats: each player's daily scan starts on the day they first play and deals the whole bank like a deck — 365 prompts means 73 days without a repeat, then the deck reshuffles (and nothing seen in the last couple of weeks comes straight back).

> "When you hear hoofbeats, think horses" — but the summit belongs to the zebras.

| Tier | Climb |
|---|---|
| Common | +200 m |
| Uncommon | +450 m |
| Rare | +700 m |
| Zebra 🦓 | +1,000 m |

365 prompts and 5,342 accepted answers across lung, airway, cardiac (incl. TEE, diastology, valves), cardiac arrest, FAST/trauma, shock, vascular, abdominal, bowel, hepatobiliary, renal, testicular, male GU, OB/GYN, pediatrics, neonatal, ocular, head & neck (thyroid, lymph nodes), neuro (transcranial Doppler), MSK/soft tissue, procedures, nerve blocks (sonoanatomy by block, LAST, pharmacology, coverage, catheters, safety), physics, and POCUS program management (incl. AI, contrast ultrasound, research).

*Educational game. Rarity tiers reflect how often learners name an answer, not disease prevalence. Not medical advice.*

---

## Download (Mac)

1. Go to the [**Releases**](../../releases) page and download `EchoPeak-mac-<version>.zip`.
2. Double-click the zip to unzip it, then drag **Echo Peak** into your Applications folder.
3. **First launch only:** the app isn't signed with a paid Apple Developer ID, so macOS will block it the first time.
   - Double-click **Echo Peak** → click **Done** (or **OK**) on the warning.
   - Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to "Echo Peak was blocked".
   - Confirm with your password. After that it opens normally.

   *Or, in Terminal:* `xattr -dr com.apple.quarantine "/Applications/Echo Peak.app"`

Works on macOS 12 Monterey or later, on both Apple Silicon and Intel Macs.

## Echo Peak web app (any computer or phone)

Play in any modern browser at **https://zacharyboivinmd.github.io/EchoPeak/** — no install needed. To keep it like an app: in Safari choose **File → Add to Dock** (Mac) or **Share → Add to Home Screen** (iPhone/iPad); in Chrome or Edge click the install icon in the address bar. You can also open `web/index.html` straight from a download of this repo.

---

## Adding prompts

Everything lives in [`web/prompts.js`](web/prompts.js). Add a block before the final `];`:

```js
  {
    id: "aaa",                      // unique, no spaces
    cat: "Vascular",                // category chip; daily picks avoid repeating a category
    q: "Name a POCUS finding of an abdominal aortic aneurysm.",
    a: [
      // [tier, "Name players see", "alias|alias|alias"]
      ["c", "Aortic diameter > 3 cm", "dilated aorta|enlarged aorta|aneurysm"],
      ["u", "Mural thrombus", "thrombus|clot"],
      ["r", "Retroperitoneal hematoma", "rp hematoma|retroperitoneal bleed"],
      ["z", "Inflammatory aneurysm (periaortic halo)", "periaortic halo|inflammatory aaa"]
    ]
  },
```

- Tiers: `c` common, `u` uncommon, `r` rare, `z` zebra.
- Matching ignores case, punctuation, apostrophes, plural *s*, and the words "sign/syndrome/disease", and forgives small typos. Add abbreviations as aliases (`pe`, `tapse`, `ij`…).
- Don't use `"` inside text (or write it as `\"`).
- Test an answer in the browser console: `EchoPeak.matchAnswer("aaa", "mural clot")`.
- New prompts join the rotation from the next reshuffle onward; each player's start date is stored on their device (`echopeak-start` in localStorage).

## Building the Mac app yourself

Needs only Apple's Command Line Tools (`xcode-select --install`):

```bash
./build.sh 1.1.0
```

This produces `dist/Echo Peak.app` (universal) and `dist/EchoPeak-mac-1.1.0.zip`.

## Publishing a release on GitHub

The included workflow builds the Mac app on GitHub's servers whenever you push a version tag:

```bash
git tag v1.1.0
git push origin v1.1.0
```

A few minutes later the zip appears on the Releases page. (You can also just upload `dist/EchoPeak-mac-*.zip` by hand under **Releases → Draft a new release**.)

The **Echo Peak web app** workflow publishes the `web/` folder to GitHub Pages on every push to `main` (the repo's **Settings → Pages → Source** must be set to **GitHub Actions**).

## Project layout

```
web/            the game (HTML/CSS/JS) — shared by the browser and Mac versions
  prompts.js    the prompt bank
mac/main.m      native macOS window (WebKit) that hosts the game
mac/make_icon.m draws the app icon at build time
build.sh        builds the .app and zip
.github/        GitHub Actions: Mac release build + GitHub Pages
```
