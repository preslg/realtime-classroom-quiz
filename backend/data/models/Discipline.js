// models/Discipline.js
import mongoose from "mongoose";

const disciplineSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, unique: true, trim: true },
        departmentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Department",
            default: null
        }
    },
    { timestamps: true }
);

export const Discipline =
    mongoose.models.Discipline || mongoose.model("Discipline", disciplineSchema);