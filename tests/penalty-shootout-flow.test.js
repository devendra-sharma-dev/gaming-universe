"use strict";

const assert = require("assert");
const path = require("path");
const express = require("express");

const penaltyShootoutRoutes = require("../backend/routes/penaltyShootout");
const engine = require("../frontend/js/penalty-shootout/engine");

async function requestJson(baseUrl, route, options = {}) {
    const res = await fetch(`${baseUrl}${route}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });
    const text = await res.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch (_e) {}
    return { status: res.status, json };
}

function createApiTestApp() {
    const testApp = express();
    testApp.use((req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Browser-Session");
        if (req.method === "OPTIONS") return res.sendStatus(204);
        next();
    });
    testApp.use(express.json());
    testApp.use("/api/v1/penalty-shootout", penaltyShootoutRoutes);
    testApp.get("/api/v1/users/me", (_req, res) => res.status(401).json({ success: false }));
    testApp.use((err, _req, res, _next) => {
        res.status(err.status || 500).json({ success: false, error: { message: err.message } });
    });
    return testApp;
}

function createStaticFrontendServer() {
    const staticApp = express();
    const frontendDir = path.resolve(__dirname, "../frontend");
    staticApp.use(express.static(frontendDir));
    return new Promise((resolve) => {
        const srv = staticApp.listen(0, "127.0.0.1", () => {
            const addr = srv.address();
            resolve({ server: srv, url: `http://127.0.0.1:${addr.port}` });
        });
    });
}

(async () => {
    console.log("Running Penalty Shootout Flow & Zero-Scroll UI Tests...\n");

    let apiServer = null;
    let staticSrv = null;

    try {
        const testApp = createApiTestApp();
        apiServer = await new Promise((resolve) => {
            const srv = testApp.listen(0, "127.0.0.1", () => resolve(srv));
        });
        const apiUrl = `http://127.0.0.1:${apiServer.address().port}`;

        // 1. Database & Guest Profile API Tests
        console.log("1. Testing API /database, /profile, and /match/complete...");
        const dbRes = await requestJson(apiUrl, "/api/v1/penalty-shootout/database");
        assert.strictEqual(dbRes.status, 200);
        assert.strictEqual(dbRes.json.data.totalTeams, 32);
        assert.strictEqual(dbRes.json.data.totalPlayers, 352);
        assert.strictEqual(dbRes.json.data.snapshot.date, "2026-11-25");

        const guestProf = await requestJson(apiUrl, "/api/v1/penalty-shootout/profile");
        assert.strictEqual(guestProf.status, 200);
        assert.strictEqual(guestProf.json.data.isGuest, true);

        // Reject incomplete / unequal match submission
        const badMatchRes = await requestJson(apiUrl, "/api/v1/penalty-shootout/match/complete", {
            method: "POST",
            body: JSON.stringify({
                match: {
                    matchId: "bad-1",
                    status: "completed",
                    winner: "player",
                    playerKicks: [{ outcome: "goal" }],
                    aiKicks: []
                }
            })
        });
        assert.strictEqual(badMatchRes.status, 400);

        // Valid equal-kick completed match
        const sampleMatch = engine.createMatchState({
            playerTeam: "AR",
            aiTeam: "FR",
            seed: 55,
            firstShooter: "player"
        });
        for (let r = 0; r < 5; r++) {
            const pt = engine.getCurrentTaker(sampleMatch, "player");
            engine.recordKickInMatch(sampleMatch, {
                shooterId: pt.id,
                shooterName: pt.displayName,
                outcome: "goal",
                outcomeDetail: "goal"
            });
            const at = engine.getCurrentTaker(sampleMatch, "ai");
            engine.recordKickInMatch(sampleMatch, {
                shooterId: at.id,
                shooterName: at.displayName,
                outcome: r === 0 ? "saved" : "goal",
                outcomeDetail: r === 0 ? "saved" : "goal"
            });
        }
        assert.strictEqual(sampleMatch.status, "completed");

        const guestComplete = await requestJson(apiUrl, "/api/v1/penalty-shootout/match/complete", {
            method: "POST",
            body: JSON.stringify({ match: sampleMatch })
        });
        assert.strictEqual(guestComplete.status, 200);
        assert.strictEqual(guestComplete.json.data.isGuest, true);
        assert(guestComplete.json.data.xpEarned > 0);
        console.log("  ✓ API database, guest profile, validation, and match completion passed.");

        // 2. Playwright Zero-Scroll & Interactive UI Tests (Desktop + Mobile)
        console.log("2. Testing Zero-Scroll UI layout across Desktop & Mobile viewports...");
        const { chromium } = require("@playwright/test");
        staticSrv = await createStaticFrontendServer();
        let browser;
        try {
            browser = await chromium.launch({ headless: true, channel: "msedge" });
        } catch (_e1) {
            try {
                browser = await chromium.launch({ headless: true, channel: "chrome" });
            } catch (_e2) {
                browser = await chromium.launch({ headless: true });
            }
        }

        try {
            // 2a. Verify result popup opens IMMEDIATELY even if /match/complete takes 4000ms (logged-in user)
            {
                const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
                const page = await ctx.newPage();
                let completeStarted = false;
                let completeResolved = false;

                await page.addInitScript((origin) => {
                    window.GAMING_UNIVERSE_API_ORIGIN = origin;
                }, apiUrl);

                await page.route("**/api/v1/users/me", async (route) => {
                    await route.fulfill({
                        status: 200,
                        contentType: "application/json",
                        body: JSON.stringify({ success: true, data: { id: "u1", username: "tester", xp: 500 } })
                    });
                });
                await page.route("**/api/v1/penalty-shootout/match/complete", async (route) => {
                    completeStarted = true;
                    await new Promise((r) => setTimeout(r, 3500));
                    completeResolved = true;
                    await route.fulfill({
                        status: 200,
                        contentType: "application/json",
                        body: JSON.stringify({ success: true, data: { isGuest: false, xpEarned: 100, totalXp: 600, stats: {}, playerStats: {}, recentMatches: [] } })
                    });
                });

                await page.goto(`${staticSrv.url}/penalty-shootout.html`, { waitUntil: "domcontentloaded" });
                await page.click("#btn-mode-quick");
                await page.click(".ps-nation-tile[data-team-code='ES']");
                await page.click(".ps-nation-tile[data-team-code='DZ']");
                await page.click("#btn-start-quick");
                await page.waitForSelector("#screen-match.active");

                // Play turns until match completes
                for (let step = 0; step < 120; step++) {
                    if (await page.locator("#screen-result.active").isVisible()) break;
                    if (await page.isVisible("#ps-shoot-controls")) {
                        const btn = page.locator("#btn-shoot-hold");
                        if (await btn.isEnabled()) {
                            const box = await btn.boundingBox();
                            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
                            await page.mouse.down();
                            await page.waitForTimeout(430);
                            await page.mouse.up();
                        }
                    } else if (await page.isVisible("#ps-gk-controls")) {
                        const cBox = await page.locator("#ps-canvas").boundingBox();
                        await page.mouse.click(cBox.x + cBox.width * 0.62, cBox.y + cBox.height * 0.28);
                    }
                    await page.waitForTimeout(350);
                }

                await page.waitForSelector("#screen-result.active", { timeout: 10000 });
                assert(completeStarted, "Background /match/complete request should be triggered");
                assert.strictEqual(completeResolved, false, "Result modal must appear BEFORE slow 3.5s /match/complete finishes");
                console.log("  ✓ Result modal opens instantly without waiting for slow /match/complete API.");
                await ctx.close();
            }

            const viewports = [
                { name: "Desktop 1280x720", width: 1280, height: 720 },
                { name: "Mobile 375x667", width: 375, height: 667 },
                { name: "Mobile 360x640", width: 360, height: 640 }
            ];

            const checkZeroScroll = async (page, label) => {
                const metrics = await page.evaluate(() => {
                    const doc = document.documentElement;
                    const vp = document.getElementById("ps-viewport");
                    const activeScreen = document.querySelector(".ps-screen.active");
                    return {
                        docScrollW: doc.scrollWidth,
                        docClientW: doc.clientWidth,
                        docScrollH: doc.scrollHeight,
                        docClientH: doc.clientHeight,
                        vpScrollH: vp ? vp.scrollHeight : 0,
                        vpClientH: vp ? vp.clientHeight : 0,
                        vpScrollW: vp ? vp.scrollWidth : 0,
                        vpClientW: vp ? vp.clientWidth : 0,
                        screenId: activeScreen ? activeScreen.id : "none"
                    };
                });
                assert(
                    metrics.docScrollW <= metrics.docClientW + 1,
                    `${label} (${metrics.screenId}) horizontal overflow: ${metrics.docScrollW} > ${metrics.docClientW}`
                );
                assert(
                    metrics.docScrollH <= metrics.docClientH + 1,
                    `${label} (${metrics.screenId}) vertical overflow: ${metrics.docScrollH} > ${metrics.docClientH}`
                );
                assert(
                    metrics.vpScrollH <= metrics.vpClientH + 2,
                    `${label} (${metrics.screenId}) viewport vertical overflow: ${metrics.vpScrollH} > ${metrics.vpClientH}`
                );
                assert(
                    metrics.vpScrollW <= metrics.vpClientW + 2,
                    `${label} (${metrics.screenId}) viewport horizontal overflow: ${metrics.vpScrollW} > ${metrics.vpClientW}`
                );
            };

            for (const vp of viewports) {
                const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
                const page = await context.newPage();
                const pageErrors = [];
                page.on("pageerror", (err) => { console.error("PAGEERROR:", err.message); pageErrors.push(err.message); });
                page.on("console", (msg) => { if (msg.type() === "error") console.error("CONSOLE ERROR:", msg.text()); });

                await page.addInitScript((origin) => {
                    window.GAMING_UNIVERSE_API_ORIGIN = origin;
                }, apiUrl);

                page.setDefaultTimeout(6000);
                await page.goto(`${staticSrv.url}/penalty-shootout.html`, { waitUntil: "domcontentloaded" });
                await page.waitForSelector("#screen-menu.active");
                await checkZeroScroll(page, vp.name);

                // Quick Match Picker (no pre-selected teams, alphabetical, no rank numbers)
                await page.click("#btn-mode-quick");
                await page.waitForSelector("#screen-quick-setup.active");
                assert.strictEqual(await page.isDisabled("#btn-start-quick"), true);
                const firstTileName = await page.locator(".ps-nation-tile .ps-nation-name").first().textContent();
                assert.strictEqual(firstTileName.trim(), "Algeria", "Teams should be sorted alphabetically");
                assert.strictEqual(await page.locator(".ps-nation-rank").count(), 0);
                await checkZeroScroll(page, vp.name);

                // Pick player & opponent teams, then kick off
                await page.click(".ps-nation-tile[data-team-code='AR']");
                await page.click(".ps-nation-tile[data-team-code='FR']");
                await page.click("#btn-start-quick");
                await page.waitForSelector("#screen-match.active");
                assert.strictEqual(await page.locator("#sb-player-rat, #sb-ai-rat").count(), 0);
                await checkZeroScroll(page, vp.name);

                // Verify 12-penalty sudden-death scoreboard never overlaps center or shrinks flags
                const sbMetrics = await page.evaluate(() => {
                    const pDots = document.getElementById("sb-player-dots");
                    const aDots = document.getElementById("sb-ai-dots");
                    pDots.innerHTML = Array.from({ length: 12 }, () => '<span class="ps-dot goal"></span>').join("");
                    aDots.innerHTML = Array.from({ length: 12 }, () => '<span class="ps-dot miss"></span>').join("");
                    const leftRect = document.querySelector(".ps-sb-left").getBoundingClientRect();
                    const centerRect = document.querySelector(".ps-sb-center").getBoundingClientRect();
                    const rightRect = document.querySelector(".ps-sb-right").getBoundingClientRect();
                    const flagRect = document.querySelector("#sb-player-flag .ps-flag-svg").getBoundingClientRect();
                    const flagWrapRect = document.querySelector("#sb-player-flag").getBoundingClientRect();
                    return { leftRect, centerRect, rightRect, flagRect, flagWrapRect };
                });
                assert(
                    sbMetrics.leftRect.right <= sbMetrics.centerRect.left + 1,
                    `${vp.name} 12-pen left scoreboard overlapped center (${sbMetrics.leftRect.right} > ${sbMetrics.centerRect.left})`
                );
                assert(
                    sbMetrics.rightRect.left >= sbMetrics.centerRect.right - 1,
                    `${vp.name} 12-pen right scoreboard overlapped center (${sbMetrics.rightRect.left} < ${sbMetrics.centerRect.right})`
                );
                const expectedFlagW = vp.width <= 640 ? 24 : 34;
                assert(
                    Math.abs(sbMetrics.flagWrapRect.width - expectedFlagW) <= 1 && Math.abs(sbMetrics.flagRect.width - expectedFlagW) <= 1,
                    `${vp.name} flag shrunk unexpectedly: wrap=${sbMetrics.flagWrapRect.width}, svg=${sbMetrics.flagRect.width}, expected=${expectedFlagW}`
                );
                await checkZeroScroll(page, `${vp.name} 12-pen sudden death`);

                // Verify leave cross button and bottom 9-zone pad were removed
                assert.strictEqual(await page.locator("#btn-match-quit").count(), 0);
                assert.strictEqual(await page.locator("#ps-zone-pad").count(), 0);

                // Play 1 live round interaction (shoot or direct goal canvas GK dive) on first viewport
                if (vp.name === "Desktop 1280x720") {
                    const isShootTurn = await page.isVisible("#ps-shoot-controls");
                    if (isShootTurn) {
                        const shootBtn = page.locator("#btn-shoot-hold");
                        const box = await shootBtn.boundingBox();
                        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
                        await page.mouse.down();
                        await page.waitForTimeout(450);
                        await page.mouse.up();
                    } else {
                        const cBox = await page.locator("#ps-canvas").boundingBox();
                        await page.mouse.click(cBox.x + cBox.width * 0.62, cBox.y + cBox.height * 0.28);
                    }
                    await page.waitForSelector(".ps-dot.goal, .ps-dot.miss", { timeout: 5000 });
                    const dotsCount = await page.locator(".ps-dot.goal, .ps-dot.miss").count();
                    assert(dotsCount >= 1, "Expected at least 1 penalty indicator dot updated after live kick");
                }

                // Reload cleanly to Menu -> World Cup Nation Picker -> Seeded R32 Bracket
                await page.goto(`${staticSrv.url}/penalty-shootout.html`, { waitUntil: "domcontentloaded" });
                await page.waitForSelector("#screen-menu.active");
                await page.click("#btn-mode-wc");
                await page.waitForSelector("#screen-quick-setup.active");
                await checkZeroScroll(page, vp.name);
                await page.click(".ps-nation-tile[data-team-code='BR']");
                await page.click("#btn-start-quick");
                await page.waitForSelector("#screen-world-cup.active");
                assert.strictEqual(await page.locator("#btn-wc-new-draw").count(), 0);
                await checkZeroScroll(page, vp.name);

                // Database screen
                await page.click("#btn-wc-back");
                await page.click("#btn-open-db");
                await page.waitForSelector("#screen-database.active");
                await checkZeroScroll(page, vp.name);

                // Stats screen
                await page.click("#btn-db-back");
                await page.click("#btn-open-stats");
                await page.waitForSelector("#screen-stats.active");
                await checkZeroScroll(page, vp.name);

                // Rules screen
                await page.click("#btn-stats-back");
                await page.click("#btn-open-rules");
                await page.waitForSelector("#screen-rules.active");
                await checkZeroScroll(page, vp.name);

                assert.strictEqual(pageErrors.length, 0, `Page errors on ${vp.name}: ${pageErrors.join("; ")}`);
                console.log(`  ✓ ${vp.name}: All screens zero-scroll & error-free.`);
                await context.close();
            }
        } finally {
            await browser.close();
        }

        console.log("\nAll Penalty Shootout Flow & Zero-Scroll UI tests PASSED! ✓");
    } finally {
        if (staticSrv) staticSrv.server.close();
        if (apiServer) apiServer.close();
    }
})();
