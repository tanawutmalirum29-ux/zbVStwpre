# ZVT Field Archive — zbVStwpre

เว็บพรีวิวแยกจากเกมจริง: ป้อม/ซอมบี้/สกิน/การโจมตี/สายฟ้าลูกโซ่/ฮีล/ป้อมพังและเกิดใหม่/ดรอป/ไอคอน/ภาพ/ยศ/กาชา/ภารกิจ

## Source of truth

ทุกครั้งที่ build ระบบ fetch `main` จาก repository สาธารณะ [ZombiesVsTowers](https://github.com/tanawutmalirum29-ux/ZombiesVsTowers) โดยตรง แล้วรวม `scr/` และ `assets/` ของ commit เดียวกันไว้ใน `dist/game/` จึงไม่ต้องคัดลอกไฟล์ขึ้น preview repo เอง ไม่เรียก API หรือบันทึกข้อมูลผู้เล่นจริง หน้าเว็บแสดง SHA และเวลาที่ build เสมอ ใช้ GAME_REF เพื่อ pin commit เมื่อจำเป็น; GAME_SOURCE_DIR สำหรับ checkout ท้องถิ่นที่สะอาดเท่านั้น

## Current data and old artwork

พรีวิวใช้ entry point จริง `index.html → scr/boot.js → scr/main.js` ของเกมหลัก โดยอ่านป้อม ซอมบี้ สกิน แผนที่ ยศ และสูตรต่าง ๆ จาก registry ของ snapshot เดียวกัน ไม่คัดลอกตัวเลขบาลานซ์มาเขียนทับเอง

- **ใช้งานจริง** เป็นค่าเริ่มต้น: หน่วยและสกินจาก registry ปัจจุบัน รวมถึง Obsidian ที่ตั้งใจใช้ภาพวาดแบบ procedural
- **ภาพสำรอง / เก่า** แยกภาพวาด fallback เดิมของป้อม ซอมบี้ และแผนที่ไว้สำหรับเปรียบเทียบ ไม่มีปุ่มส่งภาพสำรองเข้าสนามทดลอง และไม่ได้หมายความว่าหน่วยนั้นเลิกใช้งาน
- ไฟล์ภาพที่ไม่พบการอ้างอิงจาก entry page, stylesheet ที่โหลด, sprite atlas, map registry หรือ rank registry จะแสดงแยกในคลังเก่า พร้อมระบุว่า “ไม่พบการอ้างอิง” ไม่สรุปว่าเป็นหน่วยที่ถูกลบ
- `catalog.json` schema 2 เก็บรายการ active/archive และ `referencedBy` พร้อม SHA ของเกมหลัก เพื่อสืบที่มาได้ ทุกการ์ดลิงก์กลับไปไฟล์ต้นทางใน commit นั้น
- เมื่อเพิ่มระบบเรนเดอร์ใหม่ที่ใช้วิธีอ้างอิงภาพนอกเหนือจาก registry ที่รองรับ ต้องเพิ่มตัวแยกข้อมูลใน build adapter และตรวจ classification ก่อนเผยแพร่

พรีวิวรอให้ภาพสกินป้อม ภาพสกินซอมบี้ และแผนที่ที่เลือก decode เสร็จก่อนเปิดฉาก หากโหลดไม่ได้จะแจ้งข้อผิดพลาดชัดเจน ไม่เอาภาพสำรองเดิมมาแสดงแทนภาพที่ใช้จริง ชื่อแผนที่มาจาก registry และดาวยศใช้ sprite ของเกมจริง

## Viewing modes

- **สนามทดลอง**: สนาม ปุ่มเล่น/หยุด ความเร็ว สถิติ และการตั้งค่าอยู่ในหนึ่ง viewport การตั้งค่าแบ่งเป็น หน่วย / รูปลักษณ์ / เงื่อนไข
- **ดูทีละรายการ**: เปลี่ยนรายการด้วยปุ่มก่อนหน้า/ถัดไป รายละเอียดยาวแบ่งหน้าตามพื้นที่ที่มี ไม่มีพื้นที่เลื่อนซ้อนหรือการตัดข้อมูลทิ้ง
- **ภาพรวม**: รวมรายการเป็นกริด ค้นหาและเลื่อนหน้าเว็บได้ตามปกติ

เลือกชุดข้อมูลและหมวดหมู่แยกกันได้ สนามทดลองใช้ข้อมูลปัจจุบันเสมอ ภาพสำรองใช้ดูเปรียบเทียบเท่านั้น

## Local
Node 22+ และ Git:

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
Cloudflare Git integration alone rebuilds on changes to **this** repo, not the source repo. The scheduled workflow `Sync latest public game` checks upstream every 3 hours, also runnable manually. Configure a Cloudflare build/deploy hook URL for the connected site as Actions secret `CLOUDFLARE_DEPLOY_HOOK`. Set Actions variable `PREVIEW_URL` to the actual deployed base URL (optional but recommended; prevents rebuild when catalog SHA matches). If no hook is configured, the workflow still builds/tests latest source but cannot publish. Keep the hook secret. Alternatively connect a Cloudflare Pages Deploy Hook or run a manual build. The schedule is not instantaneous; GitHub can delay cron runs.

## Verification

`npm test` ตรวจ active registries, source provenance, การแบ่งไฟล์ภาพ, ภาพสำรอง, การยิง/ฮีล/พัง/เกิดใหม่ และการรอภาพที่เลือก `npm run test:browser` เปิด Chromium จริง ตรวจ 8 ขนาดจอ (คอมพิวเตอร์, iPad, มือถือแนวตั้งและแนวนอน), รายละเอียดทุกหมวด, ภาพโหลดช้า/โหลดเสีย, การแยกสกินที่ใช้จริงกับภาพเก่า และตรวจว่าพรีวิวไม่เขียนทับเซฟเกม ผลและภาพหน้าจออยู่ใน `.qa-browser/` ซึ่งไม่ถูกนำไป deploy

CI ทดสอบเส้นทาง Wrangler deploy จาก checkout ใหม่และตรวจ browser ก่อน merge `GAME_SOURCE_DIR` ต้องเป็น checkout สะอาดจาก repository เกมหลักที่กำหนดไว้ และ manifest จะระบุ SHA ของ checkout ท้องถิ่นจริงแทนการอ้างว่าเป็น `main` ล่าสุด

The preview simulates isolated combat with original entity classes and renderers. It intentionally does not run the account, save, API or campaign controller. Training scenes deliberately alter target HP, keep targets stationary in the tower demo, and omit full campaign/boss-phase progression; these constraints are disclosed in the scene notes. The challenge checkbox previews reward icons only. Loot is simulated using the local drop function, not a server guarantee. New types/assets/skins/ranks in compatible upstream catalogs appear automatically after rebuild; new mechanics or breaking API changes may need preview adapter updates. The live site retains the last successful Cloudflare deployment if a build fails.
