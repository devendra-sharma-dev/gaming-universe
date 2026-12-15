"use strict";

const mongoose = require("mongoose");

const leaderboardSubmissionSchema = new mongoose.Schema(
    {
        gameId: {
            type: String,
            required: true
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        sessionRef: {
            type: String,
            required: true
        },
        recordedAt: {
            type: Date,
            default: Date.now
        }
    },
    {
        timestamps: false
    }
);

leaderboardSubmissionSchema.index({ gameId: 1, userId: 1, sessionRef: 1 }, { unique: true });

module.exports =
    mongoose.models.LeaderboardSubmission ||
    mongoose.model("LeaderboardSubmission", leaderboardSubmissionSchema);
