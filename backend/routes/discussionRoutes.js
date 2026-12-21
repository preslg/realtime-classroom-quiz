import express from "express";
import mongoose from "mongoose";
import {
    getUserUnreadDiscussionCount,
    listUserDiscussions,
    markDiscussionSeen
} from "../services/discussions.js";

const router = express.Router();

router.get("/mine", async (req, res) => {
    try {
        const userId = String(req.query.userId || "").trim();
        console.log("[GET /api/discussions/mine] userId:", userId);

        if (!userId) {
            return res.status(400).json({ error: "userId is required." });
        }

        const data = await listUserDiscussions(userId);
        console.log("[GET /api/discussions/mine] result:", {
            threadCount: data?.threads?.length ?? 0,
            totalUnread: data?.totalUnread ?? 0,
            threads: data?.threads
        });

        res.json(data);
    } catch (err) {
        console.error("Failed to load user discussions:", err);
        res.status(500).json({ error: "Could not load discussions." });
    }
});

router.get("/unread-count", async (req, res) => {
    try {
        const userId = String(req.query.userId || "").trim();
        if (!userId) {
            return res.status(400).json({ error: "userId is required." });
        }
        const totalUnread = await getUserUnreadDiscussionCount(userId);
        res.json({ totalUnread });
    } catch (err) {
        console.error("Failed to fetch unread count:", err);
        res.status(500).json({ error: "Could not fetch unread count." });
    }
});

router.post(
    "/courses/:courseId/questions/:questionId/mark-seen",
    async (req, res) => {
        try {
            const { courseId, questionId } = req.params;
            const userId = String(req.body?.userId || "").trim();

            if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid courseId or questionId." });
            }
            if (!userId) {
                return res.status(400).json({ error: "userId is required." });
            }

            const now = new Date();
            await markDiscussionSeen({ userId, courseId, questionId, seenAt: now });
            res.json({ ok: true, lastSeenAt: now });
        } catch (err) {
            console.error("Failed to mark discussion as seen:", err);
            res.status(500).json({ error: "Could not mark discussion as seen." });
        }
    }
);

export default router;