import crypto from "crypto";
import { Router } from "express";
import { UserProfile, generateRecoveryCode } from "../data/models/UserProfile.js";
import { Course } from "../data/models/Course.js";

const MAX_CODE_ATTEMPTS = 8;

async function createUniqueGuestProfile(displayName) {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        const userId = `usr_${crypto.randomUUID()}`;
        const recoveryCode = generateRecoveryCode(8);

        try {
            return await UserProfile.create({
                userId,
                recoveryCode,
                ...(displayName ? { displayName } : {})
            });
        } catch (err) {
            // Retry on unique index collision for userId or recoveryCode
            if (err?.code === 11000) continue;
            throw err;
        }
    }

    throw new Error("Unable to generate a unique recovery code");
}

function serializeCourseForClient(courseDoc) {
    const plain = typeof courseDoc.toJSON === "function" ? courseDoc.toJSON() : { ...courseDoc };
    const { _id, __v, ...rest } = plain;
    return {
        ...rest,
        id: rest.id ?? rest.slug
    };
}

export function createProfileRouter() {
    const router = Router();

    // Auto-create a guest profile when localStorage has no active user
    router.post("/api/profile/init", async (req, res) => {
        try {
            const rawName = typeof req.body?.displayName === "string"
                ? req.body.displayName.trim()
                : "";
            const displayName = rawName ? rawName.slice(0, 60) : undefined;

            const profile = await createUniqueGuestProfile(displayName);

            return res.status(201).json({
                userId: profile.userId,
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            console.error("Failed to initialize guest profile:", err);
            return res.status(500).json({ error: "Failed to initialize profile" });
        }
    });

    // Recover an existing profile on another device using its recovery code
    router.post("/api/profile/recover", async (req, res) => {
        try {
            const recoveryCode = typeof req.body?.recoveryCode === "string"
                ? req.body.recoveryCode.trim().toUpperCase()
                : "";

            if (!recoveryCode) {
                return res.status(400).json({ error: "Recovery code is required" });
            }

            const profile = await UserProfile.findOneAndUpdate(
                { recoveryCode },
                { $set: { lastRecoveredAt: new Date() } },
                { new: true }
            );

            if (!profile) {
                return res.status(404).json({ error: "No profile found for that recovery code" });
            }

            const createdCourses = await Course.find({ createdBy: profile.userId })
                .sort({ updatedAt: -1 });

            return res.json({
                userId: profile.userId,
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName,
                courses: createdCourses.map(serializeCourseForClient)
            });
        } catch (err) {
            console.error("Failed to recover profile:", err);
            return res.status(500).json({ error: "Failed to recover profile" });
        }
    });

    return router;
}