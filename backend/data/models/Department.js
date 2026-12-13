// models/Department.js
import mongoose from "mongoose";

const departmentSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, unique: true, trim: true }
    },
    { timestamps: true }
);

export const Department =
    mongoose.models.Department || mongoose.model("Department", departmentSchema);