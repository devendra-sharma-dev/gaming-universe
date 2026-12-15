"use strict";

const LEADERBOARD_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const VALID_PERIODS = new Set(["daily", "weekly", "all-time"]);

const normalizePeriod = (value, fallback = "all-time") => {
    const p = String(value || "").trim().toLowerCase();
    return VALID_PERIODS.has(p) ? p : fallback;
};

const getIstShiftedDate = (date = new Date()) => {
    const d = date instanceof Date ? date : new Date(date);
    return new Date(d.getTime() + IST_OFFSET_MS);
};

const formatUtcDateKey = (utcDate) => utcDate.toISOString().slice(0, 10);

/**
 * Returns YYYY-MM-DD for the current day in Asia/Kolkata (IST).
 */
const getDailyPeriodKey = (date = new Date()) => formatUtcDateKey(getIstShiftedDate(date));

/**
 * Returns YYYY-MM-DD of the Monday starting the current week in Asia/Kolkata (IST).
 * Weekly periods run Monday 00:00:00 IST -> next Monday 00:00:00 IST.
 */
const getWeeklyMondayIst = (date = new Date()) => {
    const ist = getIstShiftedDate(date);
    const dayOfWeek = ist.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const daysSinceMonday = (dayOfWeek + 6) % 7;
    return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - daysSinceMonday));
};

const getWeeklyPeriodKey = (date = new Date()) => formatUtcDateKey(getWeeklyMondayIst(date));

const getPreviousDailyPeriodKey = (date = new Date()) => {
    const ist = getIstShiftedDate(date);
    const prev = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - 1));
    return formatUtcDateKey(prev);
};

const getPreviousWeeklyPeriodKey = (date = new Date()) => {
    const monday = getWeeklyMondayIst(date);
    const prevMonday = new Date(monday.getTime() - 7 * DAY_MS);
    return formatUtcDateKey(prevMonday);
};

const getPeriodInfo = (period, date = new Date()) => {
    const normalized = normalizePeriod(period);
    const ist = getIstShiftedDate(date);

    if (normalized === "daily") {
        const nextMidnightUtcMs = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_OFFSET_MS;
        return {
            period: "daily",
            periodKey: getDailyPeriodKey(date),
            previousPeriodKey: getPreviousDailyPeriodKey(date),
            timezone: LEADERBOARD_TIMEZONE,
            resetsAtUtc: new Date(nextMidnightUtcMs).toISOString(),
            resetLabel: "Resets daily at 00:00 IST"
        };
    }

    if (normalized === "weekly") {
        const monday = getWeeklyMondayIst(date);
        const nextMondayUtcMs = monday.getTime() + 7 * DAY_MS - IST_OFFSET_MS;
        return {
            period: "weekly",
            periodKey: formatUtcDateKey(monday),
            previousPeriodKey: getPreviousWeeklyPeriodKey(date),
            timezone: LEADERBOARD_TIMEZONE,
            resetsAtUtc: new Date(nextMondayUtcMs).toISOString(),
            resetLabel: "Resets Monday at 00:00 IST"
        };
    }

    return {
        period: "all-time",
        periodKey: "all-time",
        previousPeriodKey: null,
        timezone: LEADERBOARD_TIMEZONE,
        resetsAtUtc: null,
        resetLabel: "Lifetime rankings"
    };
};

module.exports = {
    LEADERBOARD_TIMEZONE,
    IST_OFFSET_MS,
    VALID_PERIODS,
    normalizePeriod,
    getDailyPeriodKey,
    getWeeklyPeriodKey,
    getPreviousDailyPeriodKey,
    getPreviousWeeklyPeriodKey,
    getPeriodInfo
};
