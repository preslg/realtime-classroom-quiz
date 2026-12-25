import mongoose from "mongoose";

const optionSchema = new mongoose.Schema({
    text: { type: String, required: true, trim: true },
    isCorrect: { type: Boolean, default: false },
    explanation: { type: String, default: "", trim: true }
});

const questionSchema = new mongoose.Schema({
    question: { type: String, required: true, trim: true },
    createdBy: { type: String, trim: true, default: "" },
    updatedBy: { type: String, trim: true, default: "" },
    editedAt: { type: Date, default: null },
    options: {
        type: [optionSchema],
        validate: {
            validator: (opts) => Array.isArray(opts) && opts.length >= 2,
            message: "A question must have at least 2 options"
        }
    }
});

const topicSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    createdBy: { type: String, trim: true, default: "" },
    questions: { type: [questionSchema], default: [] }
});

const memberSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, trim: true },
        joinedAt: { type: Date, default: Date.now }
    },
    { _id: false }
);

const voteSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true, trim: true },
        choice: { type: String, enum: ["yes", "no"], required: true },
        votedAt: { type: Date, default: Date.now }
    },
    { _id: false }
);

const proposalSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ["join_course", "edit_question", "delete_question", "delete_topic", "edit_course"],
        required: true
    },
    proposedBy: { type: String, required: true, trim: true },
    targetUserId: { type: String, trim: true, default: "" },
    topicId: { type: String, trim: true, default: "" },
    questionId: { type: String, trim: true, default: "" },
    proposedQuestion: { type: mongoose.Schema.Types.Mixed, default: null },
    proposedCourseMeta: { type: mongoose.Schema.Types.Mixed, default: null },
    reason: { type: String, trim: true, default: "" },
    votes: { type: [voteSchema], default: [] },
    status: { type: String, enum: ["open", "approved", "rejected", "expired"], default: "open" },
    createdAt: { type: Date, default: Date.now },
    expiresAt: {
        type: Date,
        default: () => new Date(Date.now() + 24 * 60 * 60 * 1000)
    },
    resolvedAt: { type: Date }
});

const courseSchema = new mongoose.Schema(
    {
        title: { type: String, required: true, trim: true },
        disciplineId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Discipline",
            default: null,
            index: true
        },
        createdBy: { type: String, required: true, trim: true, index: true },
        inviteCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
        members: { type: [memberSchema], default: [] },
        proposals: { type: [proposalSchema], default: [] },
        topics: { type: [topicSchema], default: [] }
    },
    { timestamps: true }
);

export const Course = mongoose.models.Course || mongoose.model("Course", courseSchema);