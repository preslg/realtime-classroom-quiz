import crypto from "crypto";
import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { UserProfile } from "../data/models/UserProfile.js";

function slugifyTitle(title) {
    const base = String(title || "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);

    const suffix = crypto.randomBytes(2).toString("hex");
    return `${base || "course"}-${suffix}`;
}

function normalizeQuestion(rawQuestion) {
    if (!rawQuestion || typeof rawQuestion !== "object") {
        return null;
    }

    const questionText = typeof rawQuestion.question === "string"
        ? rawQuestion.question.trim()
        : "";
    const options = Array.isArray(rawQuestion.options)
        ? rawQuestion.options.map((opt, idx) => ({
            id: typeof opt?.id === "string" && opt.id.trim()
                ? opt.id.trim()
                : `opt-${idx + 1}`,
            text: typeof opt?.text === "string" ? opt.text.trim() : "",
            isCorrect: Boolean(opt?.isCorrect),
            explanation: typeof opt?.explanation === "string" ? opt.explanation.trim() : ""
        }))
        : [];

    if (!questionText) {
        return { error: "Each question must include non-empty question text" };
    }

    if (options.length < 2 || options.some((opt) => !opt.text)) {
        return { error: "Each question must have at least 2 non-empty options" };
    }

    if (!options.some((opt) => opt.isCorrect)) {
        return { error: "Each question must mark at least one option as correct" };
    }

    return {
        value: {
            ...(typeof rawQuestion.id === "string" && rawQuestion.id.trim()
                ? { id: rawQuestion.id.trim() }
                : {}),
            question: questionText,
            options
        }
    };
}

function normalizeQuestionsList(rawQuestions) {
    if (rawQuestions === undefined) {
        return { value: [] };
    }
    if (!Array.isArray(rawQuestions)) {
        return { error: "questions must be an array" };
    }

    const normalized = [];
    for (const item of rawQuestions) {
        const result = normalizeQuestion(item);
        if (!result) {
            return { error: "Invalid question item" };
        }
        if (result.error) {
            return { error: result.error };
        }
        normalized.push(result.value);
    }

    return { value: normalized };
}

async function verifyUserExists(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
        return false;
    }
    const profile = await UserProfile.exists({ userId: userId.trim() });
    return Boolean(profile);
}

function serializeCourse(courseDoc) {
    const plain = typeof courseDoc.toJSON === "function" ? courseDoc.toJSON() : { ...courseDoc };
    const { _id, __v, ...rest } = plain;
    return {
        ...rest,
        id: rest.id ?? rest.slug
    };
}

export function createCourseRouter() {
    const router = Router();

    // List custom courses for a given userId
    router.get("/api/custom-courses", async (req, res) => {
        try {
            const userId = typeof req.query?.userId === "string" ? req.query.userId.trim() : "";
            if (!userId) {
                return res.status(400).json({ error: "userId query parameter is required" });
            }

            const courses = await Course.find({ createdBy: userId, isCustom: true })
                .sort({ updatedAt: -1 });

            return res.json({
                courses: courses.map(serializeCourse)
            });
        } catch (err) {
            console.error("Failed to fetch custom courses:", err);
            return res.status(500).json({ error: "Failed to fetch custom courses" });
        }
    });

    // Create a user-owned custom course (with optional initial topics)
    router.post("/api/custom-courses", async (req, res) => {
        try {
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
            const subject = typeof req.body?.subject === "string" ? req.body.subject.trim() : "";

            if (!userId || !title || !subject) {
                return res.status(400).json({
                    error: "userId, title, and subject are required"
                });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const rawTopics = Array.isArray(req.body?.topics) ? req.body.topics : [];
            const topics = [];

            for (const rawTopic of rawTopics) {
                const topicTitle = typeof rawTopic?.title === "string" ? rawTopic.title.trim() : "";
                if (!topicTitle) {
                    return res.status(400).json({ error: "Each topic requires a title" });
                }

                const qResult = normalizeQuestionsList(rawTopic.questions);
                if (qResult.error) {
                    return res.status(400).json({ error: qResult.error });
                }

                topics.push({
                    id: typeof rawTopic?.id === "string" && rawTopic.id.trim()
                        ? rawTopic.id.trim()
                        : `topic-${crypto.randomUUID().slice(0, 8)}`,
                    title: topicTitle,
                    createdBy: userId,
                    isCustom: true,
                    questions: qResult.value
                });
            }

            const requestedSlug = typeof req.body?.slug === "string" && req.body.slug.trim()
                ? req.body.slug.trim().toLowerCase()
                : slugifyTitle(title);

            const created = await Course.create({
                slug: requestedSlug,
                title,
                subject,
                createdBy: userId,
                isCustom: true,
                topics
            });

            return res.status(201).json(serializeCourse(created));
        } catch (err) {
            if (err?.code === 11000) {
                return res.status(409).json({ error: "A course with this slug already exists" });
            }
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create custom course:", err);
            return res.status(500).json({ error: "Failed to create custom course" });
        }
    });

    // Update a user-created course (title, subject, or topics)
    router.patch("/api/custom-courses/:slug", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }


            const course = await Course.findOne({ slug, isCustom: true });
            if (!course) {
                return res.status(404).json({ error: "Custom course not found" });
            }

            if (typeof req.body?.isPublic === "boolean") {
                course.isPublic = req.body.isPublic;
            }

            if (course.createdBy !== userId) {
                return res.status(403).json({ error: "Not authorized to modify this course" });
            }

            if (typeof req.body?.title === "string") {
                const nextTitle = req.body.title.trim();
                if (!nextTitle) {
                    return res.status(400).json({ error: "title cannot be empty" });
                }
                course.title = nextTitle;
            }

            if (typeof req.body?.subject === "string") {
                const nextSubject = req.body.subject.trim();
                if (!nextSubject) {
                    return res.status(400).json({ error: "subject cannot be empty" });
                }
                course.subject = nextSubject;
            }

            if (Array.isArray(req.body?.topics)) {
                const nextTopics = [];
                for (const rawTopic of req.body.topics) {
                    const topicTitle = typeof rawTopic?.title === "string" ? rawTopic.title.trim() : "";
                    if (!topicTitle) {
                        return res.status(400).json({ error: "Each topic requires a title" });
                    }
                    const qResult = normalizeQuestionsList(rawTopic.questions);
                    if (qResult.error) {
                        return res.status(400).json({ error: qResult.error });
                    }
                    nextTopics.push({
                        ...(rawTopic?._id ? { _id: rawTopic._id } : {}),
                        id: typeof rawTopic?.id === "string" && rawTopic.id.trim()
                            ? rawTopic.id.trim()
                            : `topic-${crypto.randomUUID().slice(0, 8)}`,
                        title: topicTitle,
                        createdBy: userId,
                        isCustom: true,
                        questions: qResult.value
                    });
                }
                course.topics = nextTopics;
            }

            await course.save();
            return res.json(serializeCourse(course));
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update custom course:", err);
            return res.status(500).json({ error: "Failed to update custom course" });
        }
    });

    // Delete a user-created course
    router.delete("/api/custom-courses/:slug", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : typeof req.query?.userId === "string"
                    ? req.query.userId.trim()
                    : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug, isCustom: true });
            if (!course) {
                return res.status(404).json({ error: "Custom course not found" });
            }

            if (course.createdBy !== userId) {
                return res.status(403).json({ error: "Not authorized to delete this course" });
            }

            await course.deleteOne();
            return res.json({ deleted: true, slug });
        } catch (err) {
            console.error("Failed to delete custom course:", err);
            return res.status(500).json({ error: "Failed to delete custom course" });
        }
    });

    // Add a custom topic (and optional questions) to a course
    router.post("/api/custom-courses/:slug/topics", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";

            if (!userId || !title) {
                return res.status(400).json({ error: "userId and title are required" });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            // Prevent adding custom topics directly into official seeded courses unless owned by user
            if (!course.isCustom || course.createdBy !== userId) {
                return res.status(403).json({
                    error: "You can only add topics to your own custom courses"
                });
            }

            const qResult = normalizeQuestionsList(req.body?.questions);
            if (qResult.error) {
                return res.status(400).json({ error: qResult.error });
            }

            const newTopic = {
                id: typeof req.body?.id === "string" && req.body.id.trim()
                    ? req.body.id.trim()
                    : `topic-${crypto.randomUUID().slice(0, 8)}`,
                title,
                createdBy: userId,
                isCustom: true,
                questions: qResult.value
            };

            course.topics.push(newTopic);
            await course.save();

            const createdTopic = course.topics[course.topics.length - 1];
            return res.status(201).json({
                topic: createdTopic.toJSON ? createdTopic.toJSON() : createdTopic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create topic:", err);
            return res.status(500).json({ error: "Failed to create topic" });
        }
    });

    function escapeRegex(value) {
        return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    // Browse public custom courses created by users
    // Browse public custom courses created by users
    router.get("/api/public-courses", async (req, res) => {
        try {
            const queryText = typeof req.query?.q === "string" ? req.query.q.trim() : "";
            const subject = typeof req.query?.subject === "string" ? req.query.subject.trim() : "";
            const excludeUserId = typeof req.query?.excludeUserId === "string"
                ? req.query.excludeUserId.trim()
                : "";

            const filter = {
                isCustom: true,
                isPublic: true
            };

            if (excludeUserId) {
                filter.createdBy = { $ne: excludeUserId };
            }

            if (subject) {
                filter.subject = new RegExp(`^${escapeRegex(subject)}$`, "i");
            }

            if (queryText) {
                const regex = new RegExp(escapeRegex(queryText), "i");
                filter.$or = [
                    { title: regex },
                    { subject: regex },
                    { "topics.title": regex }
                ];
            }

            const courses = await Course.find(filter).sort({ updatedAt: -1 });

            const creatorIds = [
                ...new Set(
                    courses
                        .map((course) => course.createdBy)
                        .filter((id) => typeof id === "string" && id.trim())
                )
            ];

            const profiles = creatorIds.length > 0
                ? await UserProfile.find({ userId: { $in: creatorIds } })
                    .select("userId displayName -_id")
                    .lean()
                : [];

            const displayNameByUserId = new Map(
                profiles.map((profile) => [profile.userId, profile.displayName || "Student"])
            );

            const publicCourses = courses.map((courseDoc) => {
                const serialized = serializeCourse(courseDoc);
                const creatorName = serialized.createdBy
                    ? displayNameByUserId.get(serialized.createdBy) ?? "Student"
                    : "Student";

                // Remove createdBy so userId is not exposed in public course listings
                const { createdBy: _omittedCreatedBy, ...safeCourse } = serialized;
                const safeTopics = Array.isArray(safeCourse.topics)
                    ? safeCourse.topics.map(({ createdBy: _topicCreatedBy, ...topicRest }) => topicRest)
                    : [];

                return {
                    ...safeCourse,
                    creatorName,
                    topics: safeTopics
                };
            });

            return res.json({
                courses: publicCourses
            });
        } catch (err) {
            console.error("Failed to fetch public courses:", err);
            return res.status(500).json({ error: "Failed to fetch public courses" });
        }
    });

    // Update a custom topic inside a course (matches by subdocument _id or topic id)
    router.patch("/api/custom-courses/:slug/topics/:topicId", async (req, res) => {
        try {
            const { slug, topicId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug, isCustom: true });
            if (!course) {
                return res.status(404).json({ error: "Custom course not found" });
            }

            if (course.createdBy !== userId) {
                return res.status(403).json({ error: "Not authorized to update topics in this course" });
            }

            const topic = course.topics.find(
                (t) => t._id?.toString() === topicId || t.id === topicId
            );

            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            if (typeof req.body?.title === "string") {
                const nextTitle = req.body.title.trim();
                if (!nextTitle) {
                    return res.status(400).json({ error: "Topic title cannot be empty" });
                }
                topic.title = nextTitle;
            }

            if (req.body?.questions !== undefined) {
                const qResult = normalizeQuestionsList(req.body.questions);
                if (qResult.error) {
                    return res.status(400).json({ error: qResult.error });
                }
                topic.questions = qResult.value;
            }

            await course.save();
            return res.json({
                topic: topic.toJSON ? topic.toJSON() : topic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update topic:", err);
            return res.status(500).json({ error: "Failed to update topic" });
        }
    });

    // Delete a custom topic from a course
    router.delete("/api/custom-courses/:slug/topics/:topicId", async (req, res) => {
        try {
            const { slug, topicId } = req.params;
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : typeof req.query?.userId === "string"
                    ? req.query.userId.trim()
                    : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug, isCustom: true });
            if (!course) {
                return res.status(404).json({ error: "Custom course not found" });
            }

            if (course.createdBy !== userId) {
                return res.status(403).json({ error: "Not authorized to delete topics from this course" });
            }

            const index = course.topics.findIndex(
                (t) => t._id?.toString() === topicId || t.id === topicId
            );

            if (index === -1) {
                return res.status(404).json({ error: "Topic not found" });
            }

            course.topics.splice(index, 1);
            await course.save();

            return res.json({
                deleted: true,
                slug,
                topicId,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to delete topic:", err);
            return res.status(500).json({ error: "Failed to delete topic" });
        }
    });

    return router;
}