"use strict";

const express = require("express");

const createHttpError = require("../utils/httpError");
const { VALID_PERIODS } = require("../utils/leaderboardPeriods");
const { getGlobalLeaderboard } = require("../services/leaderboard");
const { matchesBrowserSession } = require("../services/browserSession");

const router = express.Router();

const asyncRoute = (handler) => (request, response, next) =>
    Promise.resolve(handler(request, response, next)).catch(next);

const parsePeriodParam = (raw) => {
    const val = String(raw || "all-time").trim().toLowerCase();
    if (!VALID_PERIODS.has(val)) {
        throw createHttpError(400, "Invalid period. Use daily, weekly, or all-time.");
    }
    return val;
};

const resolveSessionUserId = (request) => {
    if (request.session?.userId && matchesBrowserSession(request.session, request.get("X-Browser-Session"))) {
        return request.session.userId;
    }
    return null;
};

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

module.exports = router;
