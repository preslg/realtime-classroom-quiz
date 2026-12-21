import mongoose from "mongoose";

const discussionReadStateSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            required: true,
            trim: true,
            index: true
        },
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true
        },
        questionId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        isParticipating: {
            type: Boolean,
            default: true
        },
        lastSeenAt: {
            type: Date,
            default: Date.now,
            required: true
        }
    },
    { timestamps: true }
);

discussionReadStateSchema.index(
    { userId: 1, questionId: 1 },
    { unique: true }
);
discussionReadStateSchema.index({ userId: 1, isParticipating: 1, lastSeenAt: -1 });

export const DiscussionReadState = mongoose.model(
    "DiscussionReadState",
    discussionReadStateSchema
);