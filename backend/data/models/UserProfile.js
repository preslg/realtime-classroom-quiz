import crypto from "crypto";
import mongoose from "mongoose";

const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRecoveryCode(length = 8) {
    const bytes = crypto.randomBytes(length);
    let raw = "";

    for (let i = 0; i < length; i++) {
        raw += RECOVERY_ALPHABET[bytes[i] % RECOVERY_ALPHABET.length];
    }

    const midpoint = Math.ceil(length / 2);
    return `${raw.slice(0, midpoint)}-${raw.slice(midpoint)}`;
}

export function createGuestUserId() {
    return `usr_${crypto.randomUUID()}`;
}

const userProfileSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            required: true,
            unique: true,
            index: true,
            trim: true
        },
        recoveryCode: {
            type: String,
            required: true,
            unique: true,
            index: true,
            trim: true,
            uppercase: true
        },
        displayName: {
            type: String,
            trim: true,
            maxlength: 60,
            default: "Student"
        },
        isSeedUser: {
            type: Boolean,
            default: false
        },
        lastRecoveredAt: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true,
        toJSON: {
            virtuals: true,
            transform(_doc, ret) {
                delete ret._id;
                delete ret.__v;
                return ret;
            }
        }
    }
);

export const UserProfile = mongoose.model("UserProfile", userProfileSchema);