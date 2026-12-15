"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const { chromium } = require("@playwright/test");

const User = require("../backend/models/User");
const { awardUserXp } = require("../backend/services/xp");
const { calculateLevelFromXp } = require("../backend/utils/level");
const userRoutes = require("../backend/routes/users");

async function run() {
    console.log("Running Level-Up Notification Popup unit & Playwright E2E tests...");

    // 1. User model defaults: new users start at level 1, notifiedLevel 1
    const freshUser = new User({ username: "Newbie", usernameNormalized: "newbie", email: "newbie@example.com" });
    assert.equal(freshUser.xp, 0);
    assert.equal(freshUser.level, 1);
    assert.equal(freshUser.notifiedLevel, 1);
    assert.equal(freshUser.toJSON().notifiedLevel, 1);
    console.log("  ✓ New user defaults verified (xp=0, level=1, notifiedLevel=1).");

    // 2. Real Express router tests for /users/me and /users/level-notification/ack + awardUserXp
    const dbUsers = new Map([
        ["user-1", { _id: "user-1", username: "AcePlayer", email: "ace@example.com", xp: 0, level: 1, notifiedLevel: 1, favorites: [], wordBombHighScore: 0 }]
    ]);

    const origFindById = User.findById;
    const origFindByIdAndUpdate = User.findByIdAndUpdate;
    const origUpdateOne = User.updateOne;

    User.findById = (id) => {
        const doc = dbUsers.get(String(id)) || null;
        const result = doc ? { ...doc } : null;
        return {
            select: () => ({
                lean: async () => (result ? { ...result } : null),
                then: (resolve, reject) => Promise.resolve(result ? { ...result } : null).then(resolve, reject)
            }),
            then: (resolve, reject) => Promise.resolve(result ? { ...result } : null).then(resolve, reject)
        };
    };

    User.findByIdAndUpdate = (id, update) => {
        const record = dbUsers.get(String(id));
        const apply = async () => {
            if (!record) return null;
            if (update.$inc?.xp) {
                record.xp += update.$inc.xp;
            }
            if (update.$max) {
                for (const [key, val] of Object.entries(update.$max)) {
                    record[key] = Math.max(Number(record[key]) || 0, val);
                }
            }
            return { ...record };
        };
        return {
            select: () => ({
                lean: apply,
                then: (resolve, reject) => apply().then(resolve, reject)
            }),
            then: (resolve, reject) => apply().then(resolve, reject)
        };
    };

    User.updateOne = async (filter, update) => {
        const record = dbUsers.get(String(filter._id));
        if (!record) return;
        if (update.$set) {
            Object.assign(record, update.$set);
        }
        if (update.$max) {
            for (const [key, val] of Object.entries(update.$max)) {
                record[key] = Math.max(Number(record[key]) || 0, val);
            }
        }
    };

    const testApp = express();
    testApp.use((req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Browser-Session");
        if (req.method === "OPTIONS") return res.sendStatus(204);
        next();
    });
    testApp.use(express.json());
    // Attach session matching browser token header for requireAuth
    const { tokenHash } = require("../backend/services/browserSession");
    testApp.use((req, _res, next) => {
        const rawToken = req.get("X-Browser-Session");
        if (rawToken) {
            req.session = {
                userId: "user-1",
                browserTokenHash: tokenHash(rawToken),
                destroy: (cb) => cb?.()
            };
        }
        next();
    });
    testApp.use("/api/v1/users", userRoutes);
    testApp.use((err, _req, res, _next) => {
        res.status(err.status || 500).json({ success: false, error: { message: err.message } });
    });

    const staticApp = express();
    staticApp.use(express.static(path.join(__dirname, "../frontend")));

    let apiSrv;
    let frontSrv;
    let browser;

    try {
        apiSrv = await new Promise((resolve) => {
            const s = testApp.listen(0, "127.0.0.1", () => resolve(s));
        });
        frontSrv = await new Promise((resolve) => {
            const s = staticApp.listen(0, "127.0.0.1", () => resolve(s));
        });

        const apiUrl = `http://127.0.0.1:${apiSrv.address().port}`;
        const frontUrl = `http://127.0.0.1:${frontSrv.address().port}`;

        // Concurrent XP updates do not lose XP or regress level, and never overwrite notifiedLevel
        await Promise.all([
            awardUserXp("user-1", 100),
            awardUserXp("user-1", 150),
            awardUserXp("user-1", 200)
        ]);
        const userRecord = dbUsers.get("user-1");
        assert.equal(userRecord.xp, 450);
        assert.equal(userRecord.level, calculateLevelFromXp(450)); // Level 4
        assert.equal(userRecord.notifiedLevel, 1, "awardUserXp must never overwrite notifiedLevel");
        console.log("  ✓ Concurrent XP updates & pending notifiedLevel preservation verified.");

        // Validate /level-notification/ack guards against invalid levels, future levels, and older levels
        const ackInvalid = await fetch(`${apiUrl}/api/v1/users/level-notification/ack`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Browser-Session": "a".repeat(64) },
            body: JSON.stringify({ level: 0 })
        });
        assert.equal(ackInvalid.status, 400);

        // Attempt to acknowledge level 99 when current level is 4 -> clamped to 4
        const ackClamp = await fetch(`${apiUrl}/api/v1/users/level-notification/ack`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Browser-Session": "a".repeat(64) },
            body: JSON.stringify({ level: 99 })
        });
        const clampJson = await ackClamp.json();
        assert.equal(ackClamp.status, 200);
        assert.equal(clampJson.data.notifiedLevel, 4);

        // Attempt to acknowledge older level 2 when notifiedLevel is already 4 -> stays 4
        const ackOlder = await fetch(`${apiUrl}/api/v1/users/level-notification/ack`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Browser-Session": "a".repeat(64) },
            body: JSON.stringify({ level: 2 })
        });
        const olderJson = await ackOlder.json();
        assert.equal(olderJson.data.notifiedLevel, 4);

        // Reset user to Level 1 (0 XP, notifiedLevel=1) for Playwright E2E scenarios
        Object.assign(userRecord, { xp: 0, level: 1, notifiedLevel: 1 });

        // Launch browser
        try {
            browser = await chromium.launch({ headless: true, channel: "msedge" });
        } catch (_e1) {
            try {
                browser = await chromium.launch({ headless: true, channel: "chrome" });
            } catch (_e2) {
                browser = await chromium.launch({ headless: true });
            }
        }

        const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
        const page = await context.newPage();
        await page.addInitScript((origin) => {
            window.GAMING_UNIVERSE_API_ORIGIN = origin;
        }, apiUrl);

        let ackCalls = 0;
        page.on("request", (req) => {
            if (req.url().includes("/api/v1/users/level-notification/ack")) {
                ackCalls += 1;
            }
        });

        // Scenario A: New user at Level 1 on homepage -> NO popup
        await page.goto(`${frontUrl}/index.html`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => document.querySelector(".navigation-player .player-name")?.textContent?.trim() === "@AcePlayer");
        await page.waitForTimeout(150);
        assert.equal(await page.locator("#level-up-overlay").count(), 0, "Level 1 user must not see level-up popup");
        assert.equal(ackCalls, 0);

        // Scenario B: User gains multiple levels (Lvl 1 -> Lvl 5 at 700 XP) while on game pages -> NO popup on game pages
        await awardUserXp("user-1", 700);
        assert.equal(userRecord.level, 5);
        assert.equal(userRecord.notifiedLevel, 1);

        for (const gamePath of ["/game.html", "/cricket.html", "/word-bomb.html", "/penalty-shootout.html"]) {
            await page.goto(`${frontUrl}${gamePath}`, { waitUntil: "domcontentloaded" });
            await page.waitForFunction(() => document.querySelector(".navigation-player .player-level")?.textContent?.trim() === "5");
            await page.waitForTimeout(120);
            assert.equal(await page.locator("#level-up-overlay").count(), 0, `Game page ${gamePath} must never show level-up popup`);
        }
        assert.equal(ackCalls, 0);

        // Scenario C: User visits homepage -> displays ONLY Level 5 popup (not 2, 3, 4)
        await page.goto(`${frontUrl}/index.html`, { waitUntil: "domcontentloaded" });
        await page.locator("#level-up-overlay").waitFor({ state: "visible" });
        assert.equal(await page.locator("#level-up-overlay").count(), 1);
        assert.equal((await page.locator("#level-up-number").textContent()).trim(), "5");
        assert.equal((await page.locator("#level-up-title").textContent()).trim(), "LEVEL 5 REACHED");
        assert.equal((await page.locator("#level-up-ack-btn").textContent()).trim(), "Awesome!");
        assert.equal(ackCalls, 0, "notifiedLevel must NOT be updated merely by showing the popup");
        assert.equal(userRecord.notifiedLevel, 1);

        // Scenario D: Refresh homepage without acknowledging -> popup reappears once (no duplicates)
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("#level-up-overlay").waitFor({ state: "visible" });
        assert.equal(await page.locator("#level-up-overlay").count(), 1);
        assert.equal((await page.locator("#level-up-number").textContent()).trim(), "5");
        assert.equal(userRecord.notifiedLevel, 1);

        // Scenario E: User reaches Level 6 WHILE Level 5 popup is open -> acknowledging Level 5 must NOT swallow Level 6!
        await awardUserXp("user-1", 300); // 700 + 300 = 1000 XP -> Level 6
        assert.equal(userRecord.level, 6);

        await page.locator("#level-up-ack-btn").click();
        await page.locator("#level-up-overlay").waitFor({ state: "hidden" });
        assert.equal(ackCalls, 1);
        assert.equal(userRecord.notifiedLevel, 5, "Acknowledging Level 5 popup must set notifiedLevel=5, leaving Level 6 pending");

        // Reload homepage -> Level 6 popup appears now!
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("#level-up-overlay").waitFor({ state: "visible" });
        assert.equal((await page.locator("#level-up-number").textContent()).trim(), "6");

        // Check mobile viewport layout cleanly fits with zero horizontal overflow
        await page.setViewportSize({ width: 375, height: 667 });
        const dialogFits = await page.evaluate(() => {
            const dlg = document.querySelector(".level-up-dialog")?.getBoundingClientRect();
            return dlg && dlg.left >= 0 && dlg.right <= window.innerWidth && dlg.top >= 0 && dlg.bottom <= window.innerHeight;
        });
        assert.ok(dialogFits, "Level-up dialog must fit cleanly inside mobile viewport");

        // Acknowledge via top-right close button (×)
        await page.locator("#level-up-close").click();
        await page.locator("#level-up-overlay").waitFor({ state: "hidden" });
        assert.equal(ackCalls, 2);
        assert.equal(userRecord.notifiedLevel, 6);

        // Reload homepage -> no popup anymore
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => document.querySelector(".navigation-player .player-level")?.textContent?.trim() === "6");
        await page.waitForTimeout(150);
        assert.equal(await page.locator("#level-up-overlay").count(), 0, "No popup after all level-ups are acknowledged");

        console.log("  ✓ Playwright E2E verified homepage-only display, multi-level skipping, unacknowledged persistence, race-safe ack, ×/Awesome buttons, and mobile layout.");
        console.log("\nAll Level-Up Notification tests PASSED! ✓");
    } finally {
        User.findById = origFindById;
        User.findByIdAndUpdate = origFindByIdAndUpdate;
        User.updateOne = origUpdateOne;
        if (browser) await browser.close();
        if (apiSrv) apiSrv.close();
        if (frontSrv) frontSrv.close();
    }
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
