// UserProfile.js
import crypto from "crypto";
import mongoose from "mongoose";

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRecoveryCode(length = 8) {
    const bytes = crypto.randomBytes(length);
    let raw = "";
    for (let i = 0; i < length; i++) {
        raw += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    }
    const mid = Math.ceil(length / 2);
    return `${raw.slice(0, mid)}-${raw.slice(mid)}`;
}

const userProfileSchema = new mongoose.Schema(
    {
        recoveryCode: { type: String, required: true, unique: true, index: true, trim: true, uppercase: true },
        displayName: { type: String, trim: true, maxlength: 60, default: "Student" },
        isSeedUser: { type: Boolean, default: false },
        lastRecoveredAt: { type: Date, default: null }
    },
    { timestamps: true }
);

export const UserProfile = mongoose.model("UserProfile", userProfileSchema);