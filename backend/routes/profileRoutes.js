import mongoose from "mongoose";
import { Router } from "express";
import { UserProfile, generateRecoveryCode } from "../data/models/UserProfile.js";
import { Course } from "../data/models/Course.js";
import { serializeCourse } from "../services/quizCatalog.js";

const MAX_CODE_ATTEMPTS = 8;

/**
 * Creates a `UserProfile` document with a unique `recoveryCode` using MongoDB `_id`.
 *
 * @param {string} [displayName] - Optional initial display name.
 * @returns {Promise<import("mongoose").Document>}
 */
async function createUniqueGuestProfile(displayName) {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
        const recoveryCode = generateRecoveryCode(8);

        try {
            return await UserProfile.create({
                recoveryCode,
                ...(displayName ? { displayName } : {})
            });
        } catch (err) {
            if (err?.code === 11000) continue;
            throw err;
        }
    }

    throw new Error("Unable to generate a unique recovery code");
}

/**
 * Creates the Express router for user profiles (`UserProfile._id`).
 *
 * @returns {import("express").Router}
 */
export function createProfileRouter() {
    const router = Router();

    /**
     * GET /api/profiles
     * @query {string} [userIds] - Comma-separated `UserProfile._id` values.
     */
    router.get("/api/profiles", async (req, res) => {
        try {
            const rawIds = typeof req.query?.userIds === "string"
                ? req.query.userIds
                : "";

            const objectIds = Array.from(
                new Set(
                    rawIds
                        .split(",")
                        .map((id) => id.trim())
                        .filter((id) => mongoose.Types.ObjectId.isValid(id))
                )
            ).map((id) => new mongoose.Types.ObjectId(id));

            if (objectIds.length === 0) {
                return res.json({ profiles: [], names: {} });
            }

            const docs = await UserProfile.find(
                { _id: { $in: objectIds } },
                { displayName: 1 }
            ).lean();

            const names = {};
            const profiles = docs.map((doc) => {
                const _id = doc._id.toString();
                const cleanName = typeof doc.displayName === "string"
                    ? doc.displayName.trim()
                    : "";
                const resolvedName = cleanName || _id;
                names[_id] = resolvedName;

                return {
                    _id,
                    displayName: resolvedName
                };
            });

            return res.json({ profiles, names });
        } catch (err) {
            console.error("Failed to resolve user profiles:", err);
            return res.status(500).json({ error: "Failed to resolve profiles" });
        }
    });

    /**
     * GET /api/profile/:userId
     * @param {string} userId - `UserProfile._id`.
     */
    router.get("/api/profile/:userId", async (req, res) => {
        try {
            const userId = typeof req.params?.userId === "string"
                ? req.params.userId.trim()
                : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const profile = await UserProfile.findById(userId).lean();
            if (!profile) {
                return res.status(404).json({ error: "Profile not found" });
            }

            return res.json({
                _id: profile._id.toString(),
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid profile id" });
            }
            console.error("Failed to fetch profile:", err);
            return res.status(500).json({ error: "Failed to fetch profile" });
        }
    });

    /**
     * POST /api/profile/init
     * @body {string} [displayName] - Optional initial display name (max 60 chars).
     */
    router.post("/api/profile/init", async (req, res) => {
        try {
            const rawName = typeof req.body?.displayName === "string"
                ? req.body.displayName.trim()
                : "";
            const displayName = rawName ? rawName.slice(0, 60) : undefined;

            const profile = await createUniqueGuestProfile(displayName);

            return res.status(201).json({
                _id: profile._id.toString(),
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            console.error("Failed to initialize guest profile:", err);
            return res.status(500).json({ error: "Failed to initialize profile" });
        }
    });

    /**
     * PATCH /api/profile
     * @body {string} userId - `UserProfile._id`.
     * @body {string} displayName - Updated display name (max 60 chars).
     */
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

            const profile = await UserProfile.findByIdAndUpdate(
                userId,
                { $set: { displayName } },
                { returnDocument: "after" }
            );

            if (!profile) {
                return res.status(404).json({ error: "Profile not found" });
            }

            return res.json({
                _id: profile._id.toString(),
                recoveryCode: profile.recoveryCode,
                displayName: profile.displayName
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid profile id" });
            }
            console.error("Failed to update profile:", err);
            return res.status(500).json({ error: "Failed to update profile" });
        }
    });

    /**
     * POST /api/profile/recover
     * @body {string} recoveryCode - Recovery code used to restore a profile.
     */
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

            const _id = profile._id.toString();
            const createdCourses = await Course.find({ createdBy: _id })
                .sort({ updatedAt: -1 });

            return res.json({
                _id,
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