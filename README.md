# ZVT Field Archive — zbVStwpre

เว็บพรีวิวแยกจากเกมจริง: ป้อม/ซอมบี้/สกิน/การโจมตี/สายฟ้าลูกโซ่/ฮีล/ป้อมพังและเกิดใหม่/ดรอป/ไอคอน/ภาพ/ยศ/กาชา/ภารกิจ

## Source of truth

ทุกครั้งที่ build ระบบ fetch `main` จาก repository สาธารณะ [ZombiesVsTowers](https://github.com/tanawutmalirum29-ux/ZombiesVsTowers) โดยตรง แล้วรวม `scr/` และ `assets/` ของ commit เดียวกันไว้ใน `dist/game/` จึงไม่ต้องคัดลอกไฟล์ขึ้น preview repo เอง ไม่เรียก API หรือบันทึกข้อมูลผู้เล่นจริง หน้าเว็บแสดง SHA และเวลาที่ build เสมอ ใช้ GAME_REF เพื่อ pin commit เมื่อจำเป็น; GAME_SOURCE_DIR สำหรับ checkout ท้องถิ่นที่สะอาดเท่านั้น

## Local
Node 22+ และ Git:
```sh
npm run build
npm test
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

The preview simulates isolated combat with original entity classes and renderers. It intentionally does not run the account, save, API or campaign controller. Loot is simulated using the local drop function, not a server guarantee. New types/assets/skins/ranks in compatible upstream catalogs appear automatically after rebuild; new mechanics or breaking API changes may need preview adapter updates. The live site retains the last successful Cloudflare deployment if a build fails.
