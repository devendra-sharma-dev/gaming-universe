"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const { chromium } = require("@playwright/test");

const {
    getDailyPeriodKey,
    getWeeklyPeriodKey,
    getPreviousDailyPeriodKey,
    getPreviousWeeklyPeriodKey,
    getPeriodInfo
} = require("../backend/utils/leaderboardPeriods");
const User = require("../backend/models/User");
const LeaderboardXpPeriod = require("../backend/models/LeaderboardXpPeriod");
const {
    recordPeriodXp,
    assignCompetitionRanks,
    getGlobalLeaderboard
} = require("../backend/services/leaderboard");
const leaderboardRoutes = require("../backend/routes/leaderboard");
const { tokenHash } = require("../backend/services/browserSession");

async function run() {
    console.log("Running Global XP Leaderboard unit, integration, and Playwright E2E tests...");

    // 1. Timezone & Period Boundary Tests (Asia/Kolkata = UTC+5:30)
    // 2026-12-15 23:59:59 IST == 2026-12-15 18:29:59 UTC
    const beforeIstMidnight = new Date("2026-12-15T18:29:59.000Z");
    // 2026-12-16 00:00:00 IST == 2026-12-15 18:30:00 UTC
    const atIstMidnight = new Date("2026-12-15T18:30:00.000Z");

    assert.equal(getDailyPeriodKey(beforeIstMidnight), "2026-12-15");
    assert.equal(getDailyPeriodKey(atIstMidnight), "2026-12-16");
    assert.equal(getPreviousDailyPeriodKey(atIstMidnight), "2026-12-15");

    // Weekly boundary: Sunday 2026-12-20 23:59:59 IST == 2026-12-20 18:29:59 UTC (week starting Mon 2026-12-14)
    const sundayEndIst = new Date("2026-12-20T18:29:59.000Z");
    // Monday 2026-12-21 00:00:00 IST == 2026-12-20 18:30:00 UTC (new week starting Mon 2026-12-21)
    const mondayStartIst = new Date("2026-12-20T18:30:00.000Z");

    assert.equal(getWeeklyPeriodKey(sundayEndIst), "2026-12-14");
    assert.equal(getWeeklyPeriodKey(mondayStartIst), "2026-12-21");
    assert.equal(getPreviousWeeklyPeriodKey(mondayStartIst), "2026-12-14");
    assert.equal(getPeriodInfo("daily", beforeIstMidnight).timezone, "Asia/Kolkata");
    assert.deepEqual(
        assignCompetitionRanks([{ x: 500 }, { x: 300 }, { x: 300 }, { x: 100 }], (i) => String(i.x)).map((i) => i.rank),
        [1, 2, 2, 4]
    );
    console.log("  ✓ Asia/Kolkata (IST) daily & Monday weekly reset boundaries and competition tie-ranking verified.");

    // 2. In-memory Mongo-compatible stores to test full service + Express routes + Playwright E2E
    const usersStore = [];
    const periodXpStore = [];

    // Seed 105 users so we can test Top 100 + outside-Top-100 rank!
    for (let i = 1; i <= 105; i++) {
        usersStore.push({
            _id: `u${String(i).padStart(3, "0")}`,
            username: `Player${String(i).padStart(3, "0")}`,
            email: `p${i}@example.com`,
            xp: (106 - i) * 100 // u001=10500 ... u105=100
        });
    }
    const meUserId = "u103"; // Rank #103 All-Time (300 XP)

    // Seed Daily & Weekly XP independently of All Time XP
    const todayKey = getDailyPeriodKey(new Date());
    const weekKey = getWeeklyPeriodKey(new Date());
    const prevWeekKey = getPreviousWeeklyPeriodKey(new Date());
    periodXpStore.push({ userId: "u005", periodType: "weekly", periodKey: prevWeekKey, xp: 9000, updatedAt: new Date(Date.now() - 86400000 * 7) });
    periodXpStore.push({ userId: "u002", periodType: "daily", periodKey: todayKey, xp: 500, updatedAt: new Date("2026-12-15T05:00:00Z") });
    periodXpStore.push({ userId: "u003", periodType: "daily", periodKey: todayKey, xp: 500, updatedAt: new Date("2026-12-15T06:00:00Z") });
    periodXpStore.push({ userId: "u004", periodType: "daily", periodKey: todayKey, xp: 300, updatedAt: new Date("2026-12-15T07:00:00Z") });
    periodXpStore.push({ userId: "u002", periodType: "weekly", periodKey: weekKey, xp: 1200, updatedAt: new Date("2026-12-15T05:00:00Z") });
    periodXpStore.push({ userId: "u004", periodType: "weekly", periodKey: weekKey, xp: 850, updatedAt: new Date("2026-12-15T07:00:00Z") });

    // Stub Mongoose models cleanly
    const origUserFind = User.find;
    const origUserFindById = User.findById;
    const origUserCount = User.countDocuments;
    const origXpFind = LeaderboardXpPeriod.find;
    const origXpFindOne = LeaderboardXpPeriod.findOne;
    const origXpCount = LeaderboardXpPeriod.countDocuments;
    const origXpUpdate = LeaderboardXpPeriod.updateOne;

    const matchFilter = (doc, filter) => {
        for (const [k, v] of Object.entries(filter || {})) {
            if (k === "$or") {
                if (!v.some((sub) => matchFilter(doc, sub))) return false;
                continue;
            }
            if (v && typeof v === "object" && !Array.isArray(v)) {
                if ("$in" in v && !v.$in.map(String).includes(String(doc[k]))) return false;
                if ("$gt" in v && !(doc[k] > v.$gt)) return false;
                if ("$lt" in v && !(doc[k] < v.$lt)) return false;
                if ("$exists" in v && v.$exists && doc[k] === undefined) return false;
                if ("$ne" in v && doc[k] === v.$ne) return false;
            } else if (String(doc[k]) !== String(v)) {
                return false;
            }
        }
        return true;
    };

    const applySort = (arr, sortSpec = {}) => {
        const keys = Object.entries(sortSpec);
        return [...arr].sort((a, b) => {
            for (const [k, dir] of keys) {
                const av = a[k] instanceof Date ? a[k].getTime() : a[k];
                const bv = b[k] instanceof Date ? b[k].getTime() : b[k];
                if (av !== bv) {
                    if (typeof av === "string" || typeof bv === "string") {
                        return String(av).localeCompare(String(bv)) * dir;
                    }
                    return (av < bv ? -1 : 1) * dir;
                }
            }
            return 0;
        });
    };

    const makeQuery = (dataPromise) => {
        let sortSpec = {};
        let limitNum = Infinity;
        const q = {
            select: () => q,
            sort: (s) => { sortSpec = s; return q; },
            limit: (n) => { limitNum = n; return q; },
            lean: async () => applySort(await dataPromise, sortSpec).slice(0, limitNum),
            then: (res, rej) => q.lean().then(res, rej)
        };
        return q;
    };

    const makeOneQuery = (dataPromise) => {
        let sortSpec = {};
        const q = {
            select: () => q,
            sort: (s) => { sortSpec = s; return q; },
            lean: async () => applySort(await dataPromise, sortSpec)[0] || null,
            then: (res, rej) => q.lean().then(res, rej)
        };
        return q;
    };

    User.find = (filter) => makeQuery(Promise.resolve(usersStore.filter((u) => matchFilter(u, filter))));
    User.findById = (id) => makeOneQuery(Promise.resolve(usersStore.filter((u) => String(u._id) === String(id))));
    User.countDocuments = async (filter) => usersStore.filter((u) => matchFilter(u, filter)).length;

    LeaderboardXpPeriod.find = (filter) => makeQuery(Promise.resolve(periodXpStore.filter((d) => matchFilter(d, filter))));
    LeaderboardXpPeriod.findOne = (filter) => makeOneQuery(Promise.resolve(periodXpStore.filter((d) => matchFilter(d, filter))));
    LeaderboardXpPeriod.countDocuments = async (filter) => periodXpStore.filter((d) => matchFilter(d, filter)).length;
    LeaderboardXpPeriod.updateOne = async (filter, update, opts = {}) => {
        let doc = periodXpStore.find((d) => matchFilter(d, filter));
        if (!doc && opts.upsert) {
            doc = { ...filter, xp: 0, updatedAt: new Date() };
            periodXpStore.push(doc);
        }
        if (doc && update.$inc?.xp) {
            doc.xp += update.$inc.xp;
            doc.updatedAt = new Date();
        }
        return { matchedCount: doc ? 1 : 0 };
    };

    let apiSrv;
    let frontSrv;
    let browser;

    try {
        // Test recordPeriodXp
        await recordPeriodXp({ userId: "u004", xpDelta: 100 });
        const u004Daily = periodXpStore.find((d) => d.userId === "u004" && d.periodType === "daily");
        assert.equal(u004Daily.xp, 400);

        // Test Global Leaderboards (All Time top 100 + outside top 100, Daily ties & champion, Weekly, unranked currentUser)
        const allTimeGlobal = await getGlobalLeaderboard({ period: "all-time", currentUserId: meUserId });
        assert.equal(allTimeGlobal.leaderboard.length, 100);
        assert.equal(allTimeGlobal.leaderboard[0].rank, 1);
        assert.equal(allTimeGlobal.leaderboard[0].xp, 10500);
        assert.equal(allTimeGlobal.currentUser.rank, 103);
        assert.equal(allTimeGlobal.currentUser.inTop100, false);
        assert.equal(allTimeGlobal.leaderboard.find((u) => u.id === "u005").isWeeklyChampion, true);

        const dailyGlobal = await getGlobalLeaderboard({ period: "daily", currentUserId: meUserId });
        assert.equal(dailyGlobal.leaderboard[0].id, "u002");
        assert.equal(dailyGlobal.leaderboard[0].rank, 1);
        assert.equal(dailyGlobal.leaderboard[1].id, "u003");
        assert.equal(dailyGlobal.leaderboard[1].rank, 1); // Tied with u002!
        assert.equal(dailyGlobal.leaderboard[2].rank, 3); // Competition rank #3!
        assert.equal(dailyGlobal.currentUser.isRanked, false);
        assert.equal(dailyGlobal.currentUser.xp, 0);

        const weeklyGlobal = await getGlobalLeaderboard({ period: "weekly", currentUserId: "u002" });
        assert.equal(weeklyGlobal.leaderboard[0].id, "u002");
        assert.equal(weeklyGlobal.leaderboard[0].xp, 1200);
        assert.equal(weeklyGlobal.currentUser.inTop100, true);
        assert.equal(weeklyGlobal.currentUser.rank, 1);
        console.log("  ✓ Global Daily, Weekly, and All-Time top-100 + outside-100 + tie-ranking verified.");

        // 3. Express API & Playwright E2E on leaderboard.html
        const testApp = express();
        testApp.use((req, res, next) => {
            res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
            res.setHeader("Access-Control-Allow-Credentials", "true");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Browser-Session");
            if (req.method === "OPTIONS") return res.sendStatus(204);
            next();
        });
        testApp.use(express.json());
        testApp.use((req, _res, next) => {
            const rawToken = req.get("X-Browser-Session");
            if (rawToken) {
                req.session = { userId: meUserId, browserTokenHash: tokenHash(rawToken), destroy: (cb) => cb?.() };
            }
            next();
        });
        testApp.get("/api/v1/users/me", (_req, res) => {
            res.json({ success: true, data: { id: meUserId, username: "Player103", email: "p103@example.com", xp: 300, level: 3, notifiedLevel: 3 } });
        });
        testApp.use("/api/v1/leaderboard", leaderboardRoutes);
        testApp.use((err, _req, res, _next) => {
            res.status(err.status || 500).json({ success: false, error: { message: err.message } });
        });

        const staticApp = express();
        staticApp.use(express.static(path.join(__dirname, "../frontend")));

        apiSrv = await new Promise((resolve) => { const s = testApp.listen(0, "127.0.0.1", () => resolve(s)); });
        frontSrv = await new Promise((resolve) => { const s = staticApp.listen(0, "127.0.0.1", () => resolve(s)); });
        const apiUrl = `http://127.0.0.1:${apiSrv.address().port}`;
        const frontUrl = `http://127.0.0.1:${frontSrv.address().port}`;

        // API validation checks
        const badPeriodRes = await fetch(`${apiUrl}/api/v1/leaderboard/global?period=yearly`);
        assert.equal(badPeriodRes.status, 400);
        const removedGamesRes = await fetch(`${apiUrl}/api/v1/leaderboard/games`);
        assert.equal(removedGamesRes.status, 404);
        const removedByGameRes = await fetch(`${apiUrl}/api/v1/leaderboard/game/estimate-it`);
        assert.equal(removedByGameRes.status, 404);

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

        // Navigate from index.html -> Leaderboard page (NOT a popup!)
        await page.goto(`${frontUrl}/index.html`, { waitUntil: "domcontentloaded" });
        await page.locator("#nav-leaderboard-btn").click();
        await page.waitForURL("**/leaderboard.html");
        await page.locator(".lb-table").waitFor({ state: "visible" });
        assert.equal(await page.locator("#leaderboard-modal").count(), 0, "Legacy popup modal must not exist");
        assert.equal(await page.locator(".lb-podium").count(), 0, "Podium visuals must NOT be rendered");
        assert.equal(await page.locator("#lb-page-subtitle").count(), 0, "Subtitle description under LEADERBOARD must be removed");
        assert.equal(await page.locator("[data-lb-scope]").count(), 0, "By-Game scope toggle must be removed");
        assert.equal(await page.locator("#lb-game-picker").count(), 0, "By-Game game selector must be removed");
        assert.equal(await page.locator(".lb-table-wrapper .lb-table-toolbar").count(), 1, "Period filter must be integrated inside table wrapper");
        assert.equal((await page.locator("#lb-table-title").textContent()).trim(), "All-Time Global Rankings");

        // Verify All-Time Global Top 100 in normal table with Gold/Silver/Bronze medal rows + outside-Top-100 user banner (#103)
        assert.equal(await page.locator(".lb-table tbody tr").count(), 100);
        const topRows = page.locator(".lb-table tbody tr");
        assert.ok((await topRows.nth(0).getAttribute("class")).includes("lb-row-gold"));
        assert.equal((await topRows.nth(0).locator(".lb-medal-tag").textContent()).trim(), "🥇");
        assert.ok((await topRows.nth(1).getAttribute("class")).includes("lb-row-silver"));
        assert.equal((await topRows.nth(1).locator(".lb-medal-tag").textContent()).trim(), "🥈");
        assert.ok((await topRows.nth(2).getAttribute("class")).includes("lb-row-bronze"));
        assert.equal((await topRows.nth(2).locator(".lb-medal-tag").textContent()).trim(), "🥉");
        assert.equal(await topRows.nth(3).locator(".lb-medal-tag").count(), 0);

        const bannerRank = (await page.locator(".lb-user-banner-rank strong").textContent()).trim();
        assert.equal(bannerRank, "#103");

        // Switch to Daily Global
        await page.locator('[data-lb-period="daily"]').click();
        await page.waitForFunction(() => document.querySelector(".lb-table tbody tr.lb-row-gold .lb-player-name")?.textContent?.includes("@Player002"));
        assert.equal((await page.locator("#lb-table-title").textContent()).trim(), "Daily Global Rankings");
        assert.equal((await page.locator(".lb-user-banner-rank strong").textContent()).trim(), "—");

        // Switch to Weekly Global
        await page.locator('[data-lb-period="weekly"]').click();
        await page.waitForFunction(() =>
            document.querySelector("#lb-table-title")?.textContent?.trim() === "Weekly Global Rankings" &&
            document.querySelector(".lb-table tbody tr.lb-row-gold .lb-col-xp strong")?.textContent?.includes("1,200 XP")
        );
        assert.ok((await page.locator(".lb-table tbody tr.lb-row-gold .lb-col-xp strong").textContent()).includes("1,200 XP"));

        // Switch back to All Time
        await page.locator('[data-lb-period="all-time"]').click();
        await page.waitForFunction(() =>
            document.querySelector("#lb-table-title")?.textContent?.trim() === "All-Time Global Rankings" &&
            document.querySelectorAll(".lb-table tbody tr").length === 100
        );
        assert.equal(await page.locator(".lb-table tbody tr").count(), 100);

        // Mobile viewport check (zero horizontal overflow)
        await page.setViewportSize({ width: 375, height: 667 });
        const fitsMobile = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.ok(fitsMobile, "Leaderboard page must have zero horizontal overflow on mobile 375x667");

        console.log("  ✓ Playwright E2E verified navigation to leaderboard.html, Daily/Weekly/All-Time toggles, Top-100 + #103 banner, and mobile layout.");
        console.log("\nAll Global XP Leaderboard tests PASSED! ✓");
    } finally {
        User.find = origUserFind;
        User.findById = origUserFindById;
        User.countDocuments = origUserCount;
        LeaderboardXpPeriod.find = origXpFind;
        LeaderboardXpPeriod.findOne = origXpFindOne;
        LeaderboardXpPeriod.countDocuments = origXpCount;
        LeaderboardXpPeriod.updateOne = origXpUpdate;
        if (browser) await browser.close();
        if (apiSrv) apiSrv.close();
        if (frontSrv) frontSrv.close();
    }
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
