"use strict";

const User = require("../models/User");
const LeaderboardXpPeriod = require("../models/LeaderboardXpPeriod");
const { calculateLevelFromXp } = require("../utils/level");
const {
    getDailyPeriodKey,
    getWeeklyPeriodKey,
    getPreviousWeeklyPeriodKey,
    getPeriodInfo
} = require("../utils/leaderboardPeriods");

const TOP_LIMIT = 100;

const upsertIncPeriodXp = async ({ userId, periodType, periodKey, xpDelta, session = null }) => {
    const filter = { periodType, periodKey, userId };
    const options = { upsert: true, ...(session ? { session } : {}) };
    try {
        await LeaderboardXpPeriod.updateOne(filter, { $inc: { xp: xpDelta } }, options);
    } catch (error) {
        if (error && error.code === 11000) {
            await LeaderboardXpPeriod.updateOne(filter, { $inc: { xp: xpDelta } }, session ? { session } : {});
            return;
        }
        throw error;
    }
};

/**
 * Records period XP (Daily & Weekly in Asia/Kolkata) alongside lifetime XP updates.
 */
const recordPeriodXp = async ({ userId, xpDelta, session = null, now = new Date() }) => {
    const validDelta = Number.isFinite(Number(xpDelta)) ? Math.max(0, Math.floor(Number(xpDelta))) : 0;
    if (!userId || validDelta <= 0) return;

    const dailyKey = getDailyPeriodKey(now);
    const weeklyKey = getWeeklyPeriodKey(now);

    await Promise.all([
        upsertIncPeriodXp({ userId, periodType: "daily", periodKey: dailyKey, xpDelta: validDelta, session }),
        upsertIncPeriodXp({ userId, periodType: "weekly", periodKey: weeklyKey, xpDelta: validDelta, session })
    ]);
};

const assignCompetitionRanks = (items, keyFn) => {
    let prevKey = null;
    let prevRank = 1;
    return items.map((item, idx) => {
        const key = keyFn(item);
        const rank = idx === 0 ? 1 : (key === prevKey ? prevRank : idx + 1);
        prevKey = key;
        prevRank = rank;
        return { ...item, rank };
    });
};

const toAvatarText = (username) => String(username || "?").trim().charAt(0).toUpperCase() || "?";

const getPreviousWeeklyChampionId = async (now = new Date()) => {
    const prevWeeklyKey = getPreviousWeeklyPeriodKey(now);
    const champ = await LeaderboardXpPeriod.findOne({
        periodType: "weekly",
        periodKey: prevWeeklyKey,
        xp: { $gt: 0 }
    })
        .sort({ xp: -1, updatedAt: 1, userId: 1 })
        .select("userId")
        .lean();
    return champ ? String(champ.userId) : null;
};

const getGlobalLeaderboard = async ({ period = "all-time", currentUserId = null, limit = TOP_LIMIT, now = new Date() } = {}) => {
    const periodInfo = getPeriodInfo(period, now);
    const weeklyChampPromise = getPreviousWeeklyChampionId(now).catch(() => null);

    if (periodInfo.period === "all-time") {
        const [weeklyChampId, topUsers, loggedInUser] = await Promise.all([
            weeklyChampPromise,
            User.find({ username: { $exists: true, $ne: null } })
                .select("username xp level")
                .sort({ xp: -1, _id: 1 })
                .limit(limit)
                .lean(),
            currentUserId
                ? User.findById(currentUserId).select("username xp level").lean()
                : Promise.resolve(null)
        ]);

        const rawItems = topUsers.map((user) => {
            const xp = user.xp || 0;
            const id = user._id.toString();
            return {
                id,
                username: user.username,
                avatarText: toAvatarText(user.username),
                level: calculateLevelFromXp(xp),
                xp,
                displayValue: `${xp.toLocaleString()} XP`,
                secondaryValue: null,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        });

        const leaderboard = assignCompetitionRanks(rawItems, (item) => String(item.xp));

        let currentUser = null;
        if (loggedInUser && loggedInUser.username) {
            const userXp = loggedInUser.xp || 0;
            const id = loggedInUser._id.toString();
            const matchedRow = leaderboard.find((u) => u.id === id);
            const higherCount = matchedRow
                ? null
                : await User.countDocuments({
                    username: { $exists: true, $ne: null },
                    xp: { $gt: userXp }
                });

            currentUser = {
                id,
                username: loggedInUser.username,
                avatarText: toAvatarText(loggedInUser.username),
                level: calculateLevelFromXp(userXp),
                xp: userXp,
                displayValue: `${userXp.toLocaleString()} XP`,
                secondaryValue: null,
                rank: matchedRow ? matchedRow.rank : higherCount + 1,
                inTop100: Boolean(matchedRow),
                isRanked: true,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        }

        return {
            scope: "global",
            period: periodInfo.period,
            periodInfo,
            leaderboard,
            currentUser
        };
    }

    // Daily or Weekly Global Leaderboard
    const [weeklyChampId, periodRecords, loggedInUser] = await Promise.all([
        weeklyChampPromise,
        LeaderboardXpPeriod.find({
            periodType: periodInfo.period,
            periodKey: periodInfo.periodKey,
            xp: { $gt: 0 }
        })
            .sort({ xp: -1, updatedAt: 1, userId: 1 })
            .limit(limit)
            .lean(),
        currentUserId
            ? User.findById(currentUserId).select("username xp level").lean()
            : Promise.resolve(null)
    ]);

    const userIds = periodRecords.map((r) => r.userId);
    const users = userIds.length > 0
        ? await User.find({ _id: { $in: userIds }, username: { $exists: true, $ne: null } })
            .select("username xp level")
            .lean()
        : [];
    const usersById = new Map(users.map((u) => [u._id.toString(), u]));

    const rawItems = periodRecords
        .map((rec) => {
            const id = String(rec.userId);
            const user = usersById.get(id);
            if (!user) return null;
            const periodXp = rec.xp || 0;
            return {
                id,
                username: user.username,
                avatarText: toAvatarText(user.username),
                level: calculateLevelFromXp(user.xp || 0),
                xp: periodXp,
                displayValue: `${periodXp.toLocaleString()} XP`,
                secondaryValue: null,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        })
        .filter(Boolean);

    const leaderboard = assignCompetitionRanks(rawItems, (item) => String(item.xp));

    let currentUser = null;
    if (loggedInUser && loggedInUser.username) {
        const id = loggedInUser._id.toString();
        const matchedRow = leaderboard.find((u) => u.id === id);

        if (matchedRow) {
            currentUser = {
                id,
                username: loggedInUser.username,
                avatarText: toAvatarText(loggedInUser.username),
                level: calculateLevelFromXp(loggedInUser.xp || 0),
                xp: matchedRow.xp,
                displayValue: matchedRow.displayValue,
                secondaryValue: null,
                rank: matchedRow.rank,
                inTop100: true,
                isRanked: true,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        } else {
            const myPeriodDoc = await LeaderboardXpPeriod.findOne({
                periodType: periodInfo.period,
                periodKey: periodInfo.periodKey,
                userId: loggedInUser._id
            }).select("xp").lean();

            const periodXp = myPeriodDoc?.xp || 0;
            let rank = null;
            let isRanked = false;
            if (periodXp > 0) {
                const higherCount = await LeaderboardXpPeriod.countDocuments({
                    periodType: periodInfo.period,
                    periodKey: periodInfo.periodKey,
                    xp: { $gt: periodXp }
                });
                rank = higherCount + 1;
                isRanked = true;
            }

            currentUser = {
                id,
                username: loggedInUser.username,
                avatarText: toAvatarText(loggedInUser.username),
                level: calculateLevelFromXp(loggedInUser.xp || 0),
                xp: periodXp,
                displayValue: `${periodXp.toLocaleString()} XP`,
                secondaryValue: null,
                rank,
                inTop100: false,
                isRanked,
                isWeeklyChampion: Boolean(weeklyChampId && id === weeklyChampId)
            };
        }
    }

    return {
        scope: "global",
        period: periodInfo.period,
        periodInfo,
        leaderboard,
        currentUser
    };
};

module.exports = {
    TOP_LIMIT,
    recordPeriodXp,
    assignCompetitionRanks,
    getGlobalLeaderboard
};
