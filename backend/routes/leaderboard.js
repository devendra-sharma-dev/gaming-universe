"use strict";

const express = require("express");

const createHttpError = require("../utils/httpError");
const { VALID_PERIODS } = require("../utils/leaderboardPeriods");
const { listLeaderboardGames, getGameLeaderboardConfig } = require("../config/leaderboardGames");
const { getGlobalLeaderboard, getGameLeaderboard } = require("../services/leaderboard");
const { matchesBrowserSession } = require("../services/browserSession");

const router = express.Router();

const asyncRoute = (fn) => (request, response, next) =>
    Promise.resolve(fn(request, response, next)).catch(next);

const resolveSessionUserId = (request) => {
    if (!request.session?.userId) return null;
    if (request.session.browserTokenHash && !matchesBrowserSession(request.session, request.get("X-Browser-Session"))) {
        return null;
    }
    return request.session.userId;
};

const parsePeriodParam = (rawPeriod) => {
    if (rawPeriod === undefined || rawPeriod === null || String(rawPeriod).trim() === "") {
        return "all-time";
    }
    const normalized = String(rawPeriod).trim().toLowerCase();
    if (!VALID_PERIODS.has(normalized)) {
        throw createHttpError(400, "Invalid period. Use daily, weekly, or all-time.");
    }
    return normalized;
};

/**
 * GET /api/v1/leaderboard/games
 * Returns the configurable games supported by By-Game leaderboards.
 */
router.get("/games", (_request, response) => {
    response.json({
        success: true,
        data: {
            games: listLeaderboardGames()
        }
    });
});

/**
 * GET /api/v1/leaderboard/global?period=daily|weekly|all-time
 */
router.get(
    "/global",
    asyncRoute(async (request, response) => {
        const period = parsePeriodParam(request.query?.period);
        const currentUserId = resolveSessionUserId(request);
        const data = await getGlobalLeaderboard({ period, currentUserId });
        response.json({ success: true, data });
    })
);

/**
 * GET /api/v1/leaderboard/game/:gameId?period=daily|weekly|all-time
 */
router.get(
    "/game/:gameId",
    asyncRoute(async (request, response) => {
        const gameId = String(request.params.gameId || "").trim().toLowerCase();
        if (!getGameLeaderboardConfig(gameId)) {
            throw createHttpError(404, "Leaderboard configuration not found for this game.");
        }
        const period = parsePeriodParam(request.query?.period);
        const currentUserId = resolveSessionUserId(request);
        const data = await getGameLeaderboard({ gameId, period, currentUserId });
        response.json({ success: true, data });
    })
);

module.exports = router;
