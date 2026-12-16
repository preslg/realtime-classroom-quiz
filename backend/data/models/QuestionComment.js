import mongoose from "mongoose";

const questionCommentSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
            index: true
        },
        questionId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            index: true
        },
        parentCommentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "QuestionComment",
            default: null,
            index: true
        },
        authorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        },
        body: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000
        },
        deletedAt: {
            type: Date,
            default: null
        },
        channel: {
            type: String,
            enum: ["public", "coauthors"],
            default: "public",
            index: true
        }
    },
    { timestamps: true }
);

questionCommentSchema.index({ courseId: 1, questionId: 1, channel: 1, createdAt: 1 });

export const QuestionComment =
    mongoose.models.QuestionComment ||
    mongoose.model("QuestionComment", questionCommentSchema);