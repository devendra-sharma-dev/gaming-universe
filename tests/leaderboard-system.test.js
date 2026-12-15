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
const {
    getGameLeaderboardConfig,
    listLeaderboardGames,
    isBetterPerformance
} = require("../backend/config/leaderboardGames");
const User = require("../backend/models/User");
const LeaderboardXpPeriod = require("../backend/models/LeaderboardXpPeriod");
const GameLeaderboardEntry = require("../backend/models/GameLeaderboardEntry");
const LeaderboardSubmission = require("../backend/models/LeaderboardSubmission");
const {
    recordPeriodXp,
    recordGamePerformance,
    recordCumulativeGameWin,
    assignCompetitionRanks,
    getGlobalLeaderboard,
    getGameLeaderboard
} = require("../backend/services/leaderboard");
const leaderboardRoutes = require("../backend/routes/leaderboard");
const { tokenHash } = require("../backend/services/browserSession");

async function run() {
    console.log("Running Complete Leaderboard System unit, integration, and Playwright E2E tests...");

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
    console.log("  ✓ Asia/Kolkata (IST) daily & Monday weekly reset boundaries verified.");

    // 2. Game Leaderboard Configuration & Tie-Breaker Rules
    const gamesList = listLeaderboardGames();
    assert.equal(gamesList.length, 9);
    assert.ok(isBetterPerformance({ primaryScore: 1.5, tieBreaker: 200 }, { primaryScore: 3.0, tieBreaker: 500 }, getGameLeaderboardConfig("estimate-it")));
    assert.ok(!isBetterPerformance({ primaryScore: 4.0, tieBreaker: 900 }, { primaryScore: 3.0, tieBreaker: 500 }, getGameLeaderboardConfig("estimate-it")));
    assert.ok(isBetterPerformance({ primaryScore: 12, tieBreaker: 25 }, { primaryScore: 12, tieBreaker: 40 }, getGameLeaderboardConfig("puzzle-quest")));
    assert.ok(isBetterPerformance({ primaryScore: 5, tieBreaker: 100 }, { primaryScore: 5, tieBreaker: 80 }, getGameLeaderboardConfig("penalty-shootout")));
    assert.deepEqual(
        assignCompetitionRanks([{ x: 500 }, { x: 300 }, { x: 300 }, { x: 100 }], (i) => String(i.x)).map((i) => i.rank),
        [1, 2, 2, 4]
    );
    console.log("  ✓ Configurable game metrics, ASC/DESC sorting, and competition tie-ranking verified.");

    // 3. In-memory Mongo-compatible stores to test full service + Express routes + Playwright E2E
    const usersStore = [];
    const periodXpStore = [];
    const gameEntriesStore = [];
    const submissionStore = [];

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

    // Stub Mongoose models cleanly
    const origUserFind = User.find;
    const origUserFindById = User.findById;
    const origUserCount = User.countDocuments;
    const origXpFind = LeaderboardXpPeriod.find;
    const origXpFindOne = LeaderboardXpPeriod.findOne;
    const origXpCount = LeaderboardXpPeriod.countDocuments;
    const origXpUpdate = LeaderboardXpPeriod.updateOne;
    const origGameFind = GameLeaderboardEntry.find;
    const origGameFindOne = GameLeaderboardEntry.findOne;
    const origGameCount = GameLeaderboardEntry.countDocuments;
    const origGameUpdate = GameLeaderboardEntry.updateOne;
    const origGameExists = GameLeaderboardEntry.exists;
    const origGameCreate = GameLeaderboardEntry.create;
    const origSubCreate = LeaderboardSubmission.create;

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

    GameLeaderboardEntry.find = (filter) => makeQuery(Promise.resolve(gameEntriesStore.filter((d) => matchFilter(d, filter))));
    GameLeaderboardEntry.findOne = (filter) => makeOneQuery(Promise.resolve(gameEntriesStore.filter((d) => matchFilter(d, filter))));
    GameLeaderboardEntry.countDocuments = async (filter) => gameEntriesStore.filter((d) => matchFilter(d, filter)).length;
    GameLeaderboardEntry.exists = (filter) => ({
        session: () => Promise.resolve(gameEntriesStore.some((d) => matchFilter(d, filter)))
    });
    GameLeaderboardEntry.updateOne = async (filter, update, opts = {}) => {
        let doc = gameEntriesStore.find((d) => matchFilter(d, filter));
        if (!doc && opts.upsert) {
            doc = { ...filter, primaryScore: 0, tieBreaker: Infinity };
            gameEntriesStore.push(doc);
        }
        if (!doc) return { matchedCount: 0 };
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$inc) {
            for (const [k, v] of Object.entries(update.$inc)) {
                doc[k] = (Number(doc[k]) || 0) + v;
            }
        }
        if (update.$min) {
            for (const [k, v] of Object.entries(update.$min)) {
                doc[k] = Math.min(Number.isFinite(Number(doc[k])) ? Number(doc[k]) : Infinity, v);
            }
        }
        return { matchedCount: 1 };
    };
    GameLeaderboardEntry.create = async (docs) => {
        const items = Array.isArray(docs) ? docs : [docs];
        for (const item of items) {
            const dup = gameEntriesStore.some(
                (d) => d.gameId === item.gameId && d.periodType === item.periodType && d.periodKey === item.periodKey && String(d.userId) === String(item.userId)
            );
            if (dup) throw Object.assign(new Error("Dup"), { code: 11000 });
            gameEntriesStore.push({ ...item });
        }
    };
    LeaderboardSubmission.create = async (docs) => {
        const items = Array.isArray(docs) ? docs : [docs];
        for (const item of items) {
            const dup = submissionStore.some(
                (s) => s.gameId === item.gameId && String(s.userId) === String(item.userId) && s.sessionRef === item.sessionRef
            );
            if (dup) throw Object.assign(new Error("Dup"), { code: 11000 });
            submissionStore.push({ ...item });
        }
    };

    let apiSrv;
    let frontSrv;
    let browser;

    try {
        // Test recordPeriodXp
        await recordPeriodXp({ userId: "u004", xpDelta: 100 });
        const u004Daily = periodXpStore.find((d) => d.userId === "u004" && d.periodType === "daily");
        assert.equal(u004Daily.xp, 400);

        // Test Global Leaderboards (All Time top 100 + outside top 100, Daily ties & champion, unranked currentUser)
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
        console.log("  ✓ Global Daily, Weekly, and All-Time top-100 + outside-100 + tie-ranking verified.");

        // Test By-Game recording, best-performance preservation, duplicate prevention, and sorting
        // Estimate It (lower error is better!)
        await recordGamePerformance({ userId: "u001", gameId: "estimate-it", primaryScore: 5.5, tieBreaker: 1000, sessionRef: "ei-1" });
        await recordGamePerformance({ userId: "u001", gameId: "estimate-it", primaryScore: 9.2, tieBreaker: 2000, sessionRef: "ei-2" }); // Worse -> must NOT overwrite 5.5
        await recordGamePerformance({ userId: "u002", gameId: "estimate-it", primaryScore: 1.25, tieBreaker: 4000, sessionRef: "ei-3" });
        const dupRes = await recordGamePerformance({ userId: "u002", gameId: "estimate-it", primaryScore: 0.1, tieBreaker: 5000, sessionRef: "ei-3" });
        assert.equal(dupRes.duplicate, true, "Duplicate sessionRef must be rejected");

        const eiBoard = await getGameLeaderboard({ gameId: "estimate-it", period: "all-time", currentUserId: meUserId });
        assert.equal(eiBoard.leaderboard[0].id, "u002");
        assert.equal(eiBoard.leaderboard[0].primaryScore, 1.25);
        assert.equal(eiBoard.leaderboard[1].id, "u001");
        assert.equal(eiBoard.leaderboard[1].primaryScore, 5.5); // Preserved better score!
        assert.equal(eiBoard.currentUser.isRanked, false);

        // Penalty Shootout (score DESC, accuracy DESC)
        await recordGamePerformance({ userId: "u001", gameId: "penalty-shootout", primaryScore: 5, tieBreaker: 83.3, sessionRef: "ps-1" });
        await recordGamePerformance({ userId: "u002", gameId: "penalty-shootout", primaryScore: 5, tieBreaker: 100.0, sessionRef: "ps-2" });
        const psBoard = await getGameLeaderboard({ gameId: "penalty-shootout", period: "daily" });
        assert.equal(psBoard.leaderboard[0].id, "u002");
        assert.equal(psBoard.leaderboard[1].id, "u001");

        // Mystery Country, Timeline, Puzzle Quest
        await recordGamePerformance({ userId: "u001", gameId: "mystery-country", primaryScore: 500, tieBreaker: 1, sessionRef: "mc-1" });
        await recordGamePerformance({ userId: "u001", gameId: "timeline", primaryScore: 180, tieBreaker: 18, sessionRef: "tl-1" });
        await recordGamePerformance({ userId: "u001", gameId: "puzzle-quest", primaryScore: 15, tieBreaker: 42, sessionRef: "pq-1", skipDedupe: true });
        await recordGamePerformance({ userId: "u002", gameId: "puzzle-quest", primaryScore: 15, tieBreaker: 28, sessionRef: "pq-2", skipDedupe: true });
        const pqBoard = await getGameLeaderboard({ gameId: "puzzle-quest", period: "weekly" });
        assert.equal(pqBoard.leaderboard[0].id, "u002"); // Same stage 15, faster time 28s!

        // Tic Tac Toe (cumulative wins + fewest moves), Word Bomb, Mini Olympics, Cricket
        await recordCumulativeGameWin({ userId: "u001", gameId: "tic-tac-toe", movesCount: 4, sessionRef: "ttt-1" });
        await recordCumulativeGameWin({ userId: "u001", gameId: "tic-tac-toe", movesCount: 3, sessionRef: "ttt-2" });
        await recordCumulativeGameWin({ userId: "u001", gameId: "tic-tac-toe", movesCount: 3, sessionRef: "ttt-2" }); // dup
        await recordCumulativeGameWin({ userId: "u002", gameId: "tic-tac-toe", movesCount: 3, sessionRef: "ttt-3" });
        const tttBoard = await getGameLeaderboard({ gameId: "tic-tac-toe", period: "all-time" });
        assert.equal(tttBoard.leaderboard[0].id, "u001");
        assert.equal(tttBoard.leaderboard[0].primaryScore, 2);
        assert.equal(tttBoard.leaderboard[0].tieBreaker, 3);

        await recordGamePerformance({ userId: "u001", gameId: "word-bomb", primaryScore: 34, tieBreaker: 60, skipDedupe: true });
        await recordGamePerformance({ userId: "u001", gameId: "mini-olympics", primaryScore: 430, tieBreaker: 3, sessionRef: "mo-1" });
        await recordGamePerformance({ userId: "u001", gameId: "cricket", primaryScore: 98, tieBreaker: 7, skipDedupe: true });
        for (const gid of ["tic-tac-toe", "word-bomb", "timeline", "mystery-country", "estimate-it", "mini-olympics", "puzzle-quest", "cricket", "penalty-shootout"]) {
            const b = await getGameLeaderboard({ gameId: gid, period: "all-time" });
            assert.ok(b && b.leaderboard.length >= 1, `Game leaderboard for ${gid} must return entries`);
        }
        console.log("  ✓ All 9 game leaderboards, best-score persistence, cumulative wins, and duplicate prevention verified.");

        // 4. Express API & Playwright E2E on leaderboard.html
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
        const badGameRes = await fetch(`${apiUrl}/api/v1/leaderboard/game/unknown-game`);
        assert.equal(badGameRes.status, 404);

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
        assert.equal(await page.locator(".lb-filter-label").count(), 0, "Text labels PERIOD/SCOPE must be removed");
        assert.equal(await page.locator(".lb-table-wrapper .lb-table-toolbar").count(), 1, "Filters must be integrated inside table wrapper");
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
        assert.ok(await page.locator("#lb-game-picker").isHidden(), "Game dropdown must be hidden on Global scope");

        // Switch to Daily Global
        await page.locator('[data-lb-period="daily"]').click();
        await page.waitForFunction(() => document.querySelector(".lb-table tbody tr.lb-row-gold .lb-player-name")?.textContent?.includes("@Player002"));
        assert.equal((await page.locator("#lb-table-title").textContent()).trim(), "Daily Global Rankings");
        assert.equal((await page.locator(".lb-user-banner-rank strong").textContent()).trim(), "—");

        // Switch to By Game -> verify all 9 games exist in dropdown -> select Estimate It
        await page.locator('[data-lb-scope="game"]').click();
        await page.locator("#lb-game-picker").waitFor({ state: "visible" });
        await page.waitForFunction(() => document.querySelectorAll("#lb-game-select option").length === 9);
        assert.equal(await page.locator("#lb-game-select option").count(), 9, "By Game dropdown must list all 9 games");
        const optionLabels = await page.locator("#lb-game-select option").allTextContents();
        assert.ok(optionLabels.every((label) => !label.includes("(") && !label.includes(")")), "Game picklist must show only game names without brackets");
        await page.locator("#lb-game-select").selectOption("estimate-it");
        await page.waitForFunction(() => document.querySelector("#lb-table-title")?.textContent?.trim() === "Daily Estimate It Rankings");

        // Switch back to All Time for Estimate It -> @Player002 (1.25% err) is #1
        await page.locator('[data-lb-period="all-time"]').click();
        await page.waitForFunction(() => document.querySelector(".lb-table tbody tr.lb-row-gold .lb-col-xp strong")?.textContent?.includes("1.25% err"));
        assert.equal((await page.locator("#lb-table-title").textContent()).trim(), "All-Time Estimate It Rankings");

        // Mobile viewport check (zero horizontal overflow)
        await page.setViewportSize({ width: 375, height: 667 });
        const fitsMobile = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.ok(fitsMobile, "Leaderboard page must have zero horizontal overflow on mobile 375x667");

        console.log("  ✓ Playwright E2E verified navigation to leaderboard.html, period/scope filters, By-Game selector, Top-100 + #103 banner, and mobile layout.");
        console.log("\nAll Complete Leaderboard System tests PASSED! ✓");
    } finally {
        User.find = origUserFind;
        User.findById = origUserFindById;
        User.countDocuments = origUserCount;
        LeaderboardXpPeriod.find = origXpFind;
        LeaderboardXpPeriod.findOne = origXpFindOne;
        LeaderboardXpPeriod.countDocuments = origXpCount;
        LeaderboardXpPeriod.updateOne = origXpUpdate;
        GameLeaderboardEntry.find = origGameFind;
        GameLeaderboardEntry.findOne = origGameFindOne;
        GameLeaderboardEntry.countDocuments = origGameCount;
        GameLeaderboardEntry.updateOne = origGameUpdate;
        GameLeaderboardEntry.exists = origGameExists;
        GameLeaderboardEntry.create = origGameCreate;
        LeaderboardSubmission.create = origSubCreate;
        if (browser) await browser.close();
        if (apiSrv) apiSrv.close();
        if (frontSrv) frontSrv.close();
    }
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
