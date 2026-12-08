import crypto from "crypto";
import { Router } from "express";
import { UserProfile, generateRecoveryCode } from "../data/models/UserProfile.js";
import { Course } from "../data/models/Course.js";
import {
    serializeCourse,
} from "../services/quizCatalog.js";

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

export function createProfileRouter() {
    const router = Router();

    // Batch-resolve display names for co-owners, contributors, and voters
    router.get("/api/profiles", async (req, res) => {
        try {
            const rawIds = typeof req.query?.userIds === "string"
                ? req.query.userIds
                : "";

            const ids = Array.from(
                new Set(
                    rawIds
                        .split(",")
                        .map((id) => id.trim())
                        .filter(Boolean)
                )
            );

            if (ids.length === 0) {
                return res.json({ profiles: [], names: {} });
            }

            const docs = await UserProfile.find(
                { userId: { $in: ids } },
                { userId: 1, displayName: 1, _id: 0 }
            ).lean();

            const names = {};
            const profiles = docs.map((doc) => {
                const cleanName = typeof doc.displayName === "string"
                    ? doc.displayName.trim()
                    : "";
                const resolvedName = cleanName || doc.userId;
                names[doc.userId] = resolvedName;

                return {
                    userId: doc.userId,
                    displayName: resolvedName
                };
            });

            return res.json({ profiles, names });
        } catch (err) {
            console.error("Failed to resolve user profiles:", err);
            return res.status(500).json({ error: "Failed to resolve profiles" });
        }
    });

    // Fetch a single profile by userId to verify existence and sync displayName
    router.get("/api/profile/:userId", async (req, res) => {
        try {
            const userId = typeof req.params?.userId === "string"
                ? req.params.userId.trim()
                : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const profile = await UserProfile.findOne({ userId }).lean();
            if (!profile) {
                return res.status(404).json({ error: "Profile not found" });
            }

            return res.json({
                userId: profile.userId,
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            console.error("Failed to fetch profile:", err);
            return res.status(500).json({ error: "Failed to fetch profile" });
        }
    });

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

    // Update the current user's display name
    router.patch("/api/profile", async (req, res) => {
        try {
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : "";
            const rawName = typeof req.body?.displayName === "string"
                ? req.body.displayName.trim()
                : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            if (!rawName) {
                return res.status(400).json({ error: "displayName cannot be empty" });
            }

            const displayName = rawName.slice(0, 60);

            const profile = await UserProfile.findOneAndUpdate(
                { userId },
                { $set: { displayName } },
                { returnDocument: "after" }
            );

            if (!profile) {
                return res.status(404).json({ error: "Profile not found" });
            }

            return res.json({
                userId: profile.userId,
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            console.error("Failed to update profile:", err);
            return res.status(500).json({ error: "Failed to update profile" });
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
                { returnDocument: "after" }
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
                courses: createdCourses.map(serializeCourse)
            });
        } catch (err) {
            console.error("Failed to recover profile:", err);
            return res.status(500).json({ error: "Failed to recover profile" });
        }
    });

    return router;
}