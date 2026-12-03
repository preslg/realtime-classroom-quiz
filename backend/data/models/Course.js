import mongoose from "mongoose";

const OptionSchema = new mongoose.Schema(
    {
        id: { type: String, required: true },
        text: { type: String, required: true },
        isCorrect: { type: Boolean, default: false },
        explanation: { type: String, default: "" }
    },
    { _id: false }
);

const QuestionSchema = new mongoose.Schema(
    {
        question: { type: String, required: true },
        options: {
            type: [OptionSchema],
            validate: [(arr) => arr.length >= 2, "At least 2 options are required."]
        }
    },
    { _id: true }
);

const TopicSchema = new mongoose.Schema(
    {
        title: { type: String, required: true },
        questions: { type: [QuestionSchema], default: [] }
    },
    { _id: true }
);

const CourseSchema = new mongoose.Schema(
    {
        slug: { type: String, required: true, unique: true, index: true },
        title: { type: String, required: true },
        subject: { type: String, required: true },
        topics: { type: [TopicSchema], default: [] }
    },
    {
        timestamps: true,
        toJSON: {
            virtuals: true,
            transform(_doc, ret) {
                ret.id = ret.slug;
                delete ret._id;
                delete ret.__v;
                if (Array.isArray(ret.topics)) {
                    ret.topics = ret.topics.map((topic) => ({
                        id: topic._id?.toString(),
                        title: topic.title,
                        questionCount: Array.isArray(topic.questions)
                            ? topic.questions.length
                            : 0
                    }));
                }
                return ret;
            }
        }
    }
);

export const Course = mongoose.model("Course", CourseSchema);