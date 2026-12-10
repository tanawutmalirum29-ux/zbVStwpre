# ZVT Field Archive — zbVStwpre

เว็บพรีวิวแยกจากเกมจริง: ป้อม/ซอมบี้/สกิน/การโจมตี/สายฟ้าลูกโซ่/ฮีล/ป้อมพังและเกิดใหม่/ดรอป/ไอคอน/ภาพ/ยศ/กาชา/ภารกิจ

## Source of truth

ระบบซิงก์ตรวจ `main` ของ repository สาธารณะ [ZombiesVsTowers](https://github.com/tanawutmalirum29-ux/ZombiesVsTowers) แล้วทดสอบก่อนบันทึก commit ที่ผ่านใน `game-source.json` การ Build ปกติดึง commit นี้โดยตรง ทำให้ผลที่ทดสอบกับผลที่เผยแพร่ใช้ต้นฉบับเดียวกัน รวม `scr/`, `assets/` และโมดูลที่ถูก import จากตำแหน่งอื่นโดยรักษาเนื้อหาไฟล์เดิมทุกไบต์ ไม่เรียก API หรือบันทึกข้อมูลผู้เล่นจริง ใช้ `GAME_REF` เพื่อทดสอบ commit ใหม่ก่อนเปลี่ยนไฟล์อ้างอิง; `GAME_SOURCE_DIR` สำหรับ checkout ท้องถิ่นที่สะอาดเท่านั้น

`catalog.json` แสดง SHA ต้นฉบับ เวลา Build และ `buildId` ที่คำนวณจากเนื้อหาเกมกับโค้ดพรีวิว มี SHA-256 ของทุกไฟล์ต้นฉบับเพื่อตรวจภาพ สีใน renderer และ CSS การแก้ภาพชื่อเดิมจึงเปลี่ยนรหัสชุดข้อมูลด้วย หน้าเว็บโหลด JavaScript, CSS และภาพจาก `snapshots/<buildId>/` ชุดเดียวกัน เพื่อไม่ให้แคชภาพเก่าปนกับโค้ดใหม่ ชื่อ `game-source.json` และเวลารันไม่ถูกนำมาคำนวณรหัสนี้ จึงตรวจเทียบผลจาก CI กับ Cloudflare ได้

## Current data and old artwork

พรีวิวใช้ entry point จริง `index.html → scr/boot.js → scr/main.js` ของเกมหลัก โดยอ่านป้อม ซอมบี้ สกิน แผนที่ ยศ และสูตรต่าง ๆ จาก registry ของ snapshot เดียวกัน ไม่คัดลอกตัวเลขบาลานซ์มาเขียนทับเอง

- **ใช้งานจริง** เป็นค่าเริ่มต้น: หน่วยและสกินจาก registry ปัจจุบัน รวมถึง Obsidian ที่ตั้งใจใช้ภาพวาดแบบ procedural
- **ภาพสำรอง / เก่า** แยกภาพวาด fallback เดิมของป้อม ซอมบี้ และแผนที่ไว้สำหรับเปรียบเทียบ ไม่มีปุ่มส่งภาพสำรองเข้าสนามทดลอง และไม่ได้หมายความว่าหน่วยนั้นเลิกใช้งาน
- ไฟล์ภาพที่ไม่พบการอ้างอิงจาก entry page, stylesheet ที่โหลด, โมดูลที่ entry point ใช้งาน, manifest ภาพ, map registry หรือ rank registry จะแสดงแยกในคลังเก่า พร้อมระบุว่า “ไม่พบการอ้างอิง” ไม่สรุปว่าเป็นหน่วยที่ถูกลบ ภาพโจมตีซอมบี้ทุกชนิด/สกินถูกค้นจาก manifest จริง รวมถึงภาพเคลื่อนไหวและภาพสำรองที่ renderer ปัจจุบันยังอ้างอิง
- `catalog.json` schema 2 เก็บรายการ active/archive และ `referencedBy` พร้อม SHA ของเกมหลัก เพื่อสืบที่มาได้ ทุกการ์ดลิงก์กลับไปไฟล์ต้นทางใน commit นั้น
- เมื่อเพิ่มระบบเรนเดอร์ใหม่ที่ใช้วิธีอ้างอิงภาพนอกเหนือจาก registry ที่รองรับ ต้องเพิ่มตัวแยกข้อมูลใน build adapter และตรวจ classification ก่อนเผยแพร่

สีทรัพยากร รูปดาวยศ และรูปแบบของดรอปใช้ `game-visuals.css` ที่สร้างจาก stylesheet ต้นฉบับตามลำดับที่เกมโหลด รวมเงื่อนไข media query และ animation โดยไม่คัดลอกหน้าตาหรือสูตรสีมาเก็บตายตัวในพรีวิว ตัวตรวจ import graph จะหยุด Build พร้อมระบุชื่อไฟล์ทันทีหากเกมย้าย/ลบโมดูลที่พรีวิวยังเรียกใช้

พรีวิวรอให้ภาพสกินป้อม ภาพเคลื่อนไหวซอมบี้ ชุดท่าโจมตีที่ใช้ในฉาก และแผนที่ที่เลือก decode เสร็จก่อนเปิดฉาก หากโหลดไม่ได้จะแจ้งข้อผิดพลาดชัดเจน ไม่เอาภาพสำรองเดิมมาแสดงแทนภาพที่ใช้จริง ชื่อแผนที่มาจาก registry และดาวยศใช้ sprite ของเกมจริง

## Viewing modes

- **สนามทดลอง**: สนาม ปุ่มเล่น/หยุด ความเร็ว สถิติ และการตั้งค่าอยู่ในหนึ่ง viewport การตั้งค่าแบ่งเป็น หน่วย / รูปลักษณ์ / เงื่อนไข
- **ดูทีละรายการ**: เปลี่ยนรายการด้วยปุ่มก่อนหน้า/ถัดไป รายละเอียดยาวแบ่งหน้าตามพื้นที่ที่มี ไม่มีพื้นที่เลื่อนซ้อนหรือการตัดข้อมูลทิ้ง
- **ภาพรวม**: รวมรายการเป็นกริด ค้นหาและเลื่อนหน้าเว็บได้ตามปกติ

เลือกชุดข้อมูลและหมวดหมู่แยกกันได้ สนามทดลองใช้ข้อมูลปัจจุบันเสมอ ภาพสำรองใช้ดูเปรียบเทียบเท่านั้น

## Local
Node 24+ และ Git:

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
npm run dev
```

## Cloudflare Workers (Git integration)
- Repository: **zbVStwpre**, branch **main**, root: repository root
- Build command: leave blank (Wrangler custom build fetches the game and runs tests automatically).
- Deploy command: `npx wrangler deploy` (or `npm run deploy` for pinned Wrangler 4.172.1).
- `wrangler.jsonc` includes `build.command`, so even the default Cloudflare deploy command builds `dist` first. A tracked empty directory marker handles Wrangler versions that validate the assets directory before running the build. Generated assets remain untracked.
- CI executes `wrangler deploy --dry-run` from a clean checkout to catch deployment regressions before publishing.
- Worker name: `zbvstwpre` (แยกจากเกมจริง)
- No API/database keys needed for the preview runtime.

Cloudflare Pages alternative: connect this repository, build command `npm run build && npm test`, output `dist`, production branch `main`.

## Automatic upstream refresh

`Sync latest public game` checks upstream every 5 minutes (minutes 3, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53 and 58), runs on preview `main` pushes, and can also run manually. GitHub may delay scheduled runs. An optional authenticated `repository_dispatch` event named `game-updated` can start it immediately from another integration; polling works without configuring that integration.

The workflow resolves **one exact upstream commit**, builds it with `GAME_REF=<sha>`, and runs the unit tests. It compares the live `catalog.json` with both the upstream SHA and the stable `buildId`: a matching game revision with old preview code, images or CSS is still considered stale. Changed content must also pass the browser checks before publication.

After validation, the workflow commits `game-source.json` to preview `main` with the built-in `GITHUB_TOKEN` (`contents: write`). Cloudflare's existing Git integration receives this preview-repository push and builds the **locked, tested** game revision. A required Cloudflare Deploy Hook is no longer a missing link. `CLOUDFLARE_DEPLOY_HOOK` remains optional for installations that also want an explicit rebuild request. The workflow performs all checks itself because bot pushes using `GITHUB_TOKEN` do not start recursive GitHub Actions runs. It never force-pushes; if `main` changes while checks are running, it fails and the next run validates the new preview code.

Production verification uses the public URL in `preview-config.json`; an Actions variable `PREVIEW_URL` overrides it when moving the site. The workflow polls production for the **same SHA and buildId** and reports success only after they match. A failed build, changed interface, missing art, missing deployment configuration, refused Git push or stale production deployment remains a visible failure in [Actions](https://github.com/tanawutmalirum29-ux/zbVStwpre/actions/workflows/sync-game.yml). Failed runs retain the catalog and available browser diagnostics. No failure is silently relabeled as a successful update.

The source lock records the successful validation time. If the same upstream version still has not reached production, the next scheduled run validates it again and writes a fresh marker commit to retry Cloudflare's Git deployment. Existing production stays on its last successful deployment until the new one is ready. Cloudflare automatic production builds must remain enabled and the watch-path configuration must include `game-source.json` (or all files). Any repository protection rule must permit this narrowly scoped automation push; otherwise Actions clearly reports the refused update.

The workflow follows compatible changes in the source registries and renderers automatically, including image and color edits. A future breaking interface change can still need an adapter change: compatibility checks stop publication and expose the failure instead of quietly serving a mismatched preview as current.

## Verification

`npm test` ตรวจ active registries, source provenance, การแบ่งไฟล์ภาพ, ภาพสำรอง, การยิง/ฮีล/พัง/เกิดใหม่ และการรอภาพที่เลือก `npm run test:browser` เปิด Chromium จริง ตรวจ 8 ขนาดจอ (คอมพิวเตอร์, iPad, มือถือแนวตั้งและแนวนอน), รายละเอียดทุกหมวด, ภาพโหลดช้า/โหลดเสีย, การแยกสกินที่ใช้จริงกับภาพเก่า และตรวจว่าพรีวิวไม่เขียนทับเซฟเกม ผลและภาพหน้าจออยู่ใน `.qa-browser/` ซึ่งไม่ถูกนำไป deploy

CI ทดสอบเส้นทาง Wrangler deploy จาก checkout ใหม่และตรวจ browser ก่อน merge `GAME_SOURCE_DIR` ต้องเป็น checkout สะอาดจาก repository เกมหลักที่กำหนดไว้ และ manifest จะระบุ SHA ของ checkout ท้องถิ่นจริงแทนการอ้างว่าเป็น `main` ล่าสุด

The preview simulates isolated combat with original entity classes, renderers, zombie/projectile updates, healer resolution and relay/barrier logic. It does not invoke save or reward APIs or run the full campaign controller. Training scenes deliberately alter target HP and keep targets stationary in the tower demo; these constraints are disclosed in the scene notes. Diamond amounts in reward demos are explicit visual samples, never a fabricated random drop rate. The challenge checkbox selects challenge reward icons and hides EXP.

An open tab checks the publication catalog every minute while visible and checks the source GitHub commit at most once every five minutes. It distinguishes current, waiting for update, and unable to verify. Once a complete new snapshot is published, it reopens that version automatically and restores the selected scene, skin, map and viewing category. A cache-busting URL and reload guard prevent mixed versions or a repeated reload loop.

Browser regressions compare every current tower/zombie skin portrait against the original renderer pixels, all map pixels, every attack frame and its gameplay event, and original rank/currency/pickup CSS. The live site retains the last successful deployment if compatibility checks fail; the status remains stale or unverified instead of claiming success.

## Live upstream source, not a second game repository

The preview Git history tracks **preview UI, simulation adapters, tests and build tooling only**, not a separate copy of the game code or assets. Every release fetches the selected upstream `ZombiesVsTowers/main` commit into a temporary directory and imports its actual game modules and image files. Cloudflare publishes those originals as one immutable, verified version of the preview; the browser is never allowed to mix new assets with old renderer code. Consequently the website is **automatically refreshed after deployment**, rather than loading arbitrary untested GitHub code during every visit.

The quick scheduler polls the source every five minutes, avoids heavy tests for a source SHA/build already verified live, and performs the full build, original-art tests, browser checks and deployment verification when needed. GitHub can delay or drop scheduled workflow runs. The existing optional `game-updated` repository dispatch supports an immediate event-driven update from a game-repo workflow when configured with a write-capable token.

Dynamic filenames including damaged tower heads and zombie death animations are now discovered by **calling the real upstream loader functions** and tracing image requests. No fixed list of those variants is maintained in this repository, so new live art cannot be wrongly classified as unused merely because its filename is generated at runtime.
