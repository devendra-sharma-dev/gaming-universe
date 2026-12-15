"use strict";

const mongoose = require("mongoose");

const leaderboardXpPeriodSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        periodType: {
            type: String,
            enum: ["daily", "weekly"],
            required: true
        },
        periodKey: {
            type: String,
            required: true
        },
        xp: {
            type: Number,
            default: 0,
            min: 0
        }
    },
    {
        timestamps: true
    }
);

leaderboardXpPeriodSchema.index({ periodType: 1, periodKey: 1, userId: 1 }, { unique: true });
leaderboardXpPeriodSchema.index({ periodType: 1, periodKey: 1, xp: -1, updatedAt: 1, userId: 1 });

module.exports =
    mongoose.models.LeaderboardXpPeriod ||
    mongoose.model("LeaderboardXpPeriod", leaderboardXpPeriodSchema);
