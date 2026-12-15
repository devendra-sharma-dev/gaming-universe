"use strict";

const mongoose = require("mongoose");

const gameLeaderboardEntrySchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        gameId: {
            type: String,
            required: true
        },
        periodType: {
            type: String,
            enum: ["daily", "weekly", "all-time"],
            required: true
        },
        periodKey: {
            type: String,
            required: true
        },
        primaryScore: {
            type: Number,
            required: true
        },
        tieBreaker: {
            type: Number,
            default: 0
        },
        achievedAt: {
            type: Date,
            default: Date.now
        },
        sessionRef: {
            type: String,
            default: null
        },
        meta: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        }
    },
    {
        timestamps: true
    }
);

gameLeaderboardEntrySchema.index({ gameId: 1, periodType: 1, periodKey: 1, userId: 1 }, { unique: true });
gameLeaderboardEntrySchema.index({ gameId: 1, periodType: 1, periodKey: 1, primaryScore: -1, tieBreaker: -1, achievedAt: 1, userId: 1 });
gameLeaderboardEntrySchema.index({ gameId: 1, periodType: 1, periodKey: 1, primaryScore: -1, tieBreaker: 1, achievedAt: 1, userId: 1 });
gameLeaderboardEntrySchema.index({ gameId: 1, periodType: 1, periodKey: 1, primaryScore: 1, tieBreaker: -1, achievedAt: 1, userId: 1 });

module.exports =
    mongoose.models.GameLeaderboardEntry ||
    mongoose.model("GameLeaderboardEntry", gameLeaderboardEntrySchema);
