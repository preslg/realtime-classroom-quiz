import crypto from "crypto";
import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { UserProfile } from "../data/models/UserProfile.js";
import {
    getAvailableCourses,
    formatCoursesForCatalog,
    generateQuizFromSelections,
    serializeCourse
} from "../services/quizCatalog.js";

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

function generateInviteCode() {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ensureCourseMembers(course) {
    if (!Array.isArray(course.members)) {
        course.members = [];
    }
    if (course.members.length === 0 && course.createdBy) {
        course.members.push({
            userId: course.createdBy,
            joinedAt: course.createdAt || new Date()
        });
    }
}

function isCourseMember(course, userId) {
    if (!course || !userId) return false;
    ensureCourseMembers(course);
    return course.members.some((m) => m.userId === userId);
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

function applyApprovedProposal(course, proposal) {
    switch (proposal.type) {
        case "join_course": {
            const targetId = proposal.targetUserId || proposal.proposedBy;
            if (targetId && !isCourseMember(course, targetId)) {
                course.members.push({ userId: targetId, joinedAt: new Date() });
            }
            break;
        }

        case "edit_question": {
            const topic = course.topics.find((t) => t.id === proposal.topicId);
            if (!topic || !proposal.proposedQuestion) break;

            const qIndex = topic.questions.findIndex((q) => q.id === proposal.questionId);
            if (qIndex === -1) break;

            const existingQuestion = topic.questions[qIndex];
            topic.questions[qIndex] = {
                id: existingQuestion.id,
                question: proposal.proposedQuestion.question,
                options: proposal.proposedQuestion.options,
                createdBy: existingQuestion.createdBy
            };
            break;
        }

        case "delete_question": {
            const topic = course.topics.find((t) => t.id === proposal.topicId);
            if (!topic) break;

            const qIndex = topic.questions.findIndex((q) => q.id === proposal.questionId);
            if (qIndex !== -1) {
                topic.questions.splice(qIndex, 1);
            }
            break;
        }

        case "delete_topic": {
            const tIndex = course.topics.findIndex((t) => t.id === proposal.topicId);
            if (tIndex !== -1) {
                course.topics.splice(tIndex, 1);
            }
            break;
        }

        case "edit_course": {
            const meta = proposal.proposedCourseMeta || {};
            if (typeof meta.title === "string" && meta.title.trim()) {
                course.title = meta.title.trim();
            }
            if (typeof meta.subject === "string" && meta.subject.trim()) {
                course.subject = meta.subject.trim();
            }
            break;
        }

        default:
            break;
    }
}

function evaluateProposalMajority(course, proposal) {
    if (!proposal || proposal.status !== "open") return;

    ensureCourseMembers(course);
    const validMemberIds = new Set(course.members.map((m) => m.userId));
    const memberCount = validMemberIds.size;
    if (memberCount === 0) return;

    // Count only votes from current course members
    const activeVotes = (proposal.votes || []).filter((v) => validMemberIds.has(v.userId));
    const yesCount = activeVotes.filter((v) => v.choice === "yes").length;
    const noCount = activeVotes.filter((v) => v.choice === "no").length;

    const requiredYes = Math.floor(memberCount / 2) + 1;
    const maxPossibleNoBeforeBlock = memberCount - requiredYes;

    if (yesCount >= requiredYes) {
        proposal.status = "approved";
        proposal.resolvedAt = new Date();
        applyApprovedProposal(course, proposal);
    } else if (noCount > maxPossibleNoBeforeBlock) {
        proposal.status = "rejected";
        proposal.resolvedAt = new Date();
    }
}

export function createCourseRouter({
    getRoom,
    getActiveRoomCount,
    getStudentCount,
    emitCourseUpdated
} = {}) {
    const router = Router();

    function broadcastCourseUpdate(courseDoc, actorUserId, reason) {
        if (typeof emitCourseUpdated !== "function" || !courseDoc) return;
        emitCourseUpdated(serializeCourse(courseDoc), {
            actorUserId,
            reason
        });
    }

    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            activeRooms: typeof getActiveRoomCount === "function" ? getActiveRoomCount() : 0
        });
    });

    router.get("/api/courses", async (req, res) => {
        try {
            const userId = typeof req.query?.userId === "string" ? req.query.userId.trim() : "";
            const availableCourses = await getAvailableCourses({ userId });
            const courses = formatCoursesForCatalog(availableCourses, userId);
            return res.json({ courses });
        } catch (err) {
            console.error("Error fetching courses:", err);
            return res.status(500).json({ error: "Failed to load courses" });
        }
    });

    router.post("/api/solo-quiz", async (req, res) => {
        try {
            const { selections, randomize = true } = req.body || {};

            if (!Array.isArray(selections) || selections.length === 0) {
                return res.status(400).json({
                    error: "Course selections are required to generate a practice quiz"
                });
            }

            const generatedQuiz = await generateQuizFromSelections(selections, {
                randomize: Boolean(randomize)
            });

            if (!generatedQuiz.questions || generatedQuiz.questions.length === 0) {
                return res.status(404).json({
                    error: "No questions generated for the selected courses"
                });
            }

            return res.json({
                title: generatedQuiz.title,
                subject: generatedQuiz.subject,
                totalQuestions: generatedQuiz.questions.length,
                questions: generatedQuiz.questions
            });
        } catch (err) {
            console.error("Error generating solo quiz:", err);
            return res.status(500).json({ error: "Failed to generate practice quiz" });
        }
    });

    router.get("/api/rooms/:roomId", (req, res) => {
        const room = typeof getRoom === "function" ? getRoom(req.params.roomId) : null;
        if (!room) {
            return res.status(404).json({ error: "Room not found" });
        }

        const studentCount =
            typeof getStudentCount === "function"
                ? getStudentCount(room)
                : Object.keys(room.students || {}).length;

        return res.json({
            roomId: room.roomId,
            title: room.title,
            subject: room.subject,
            totalQuestions: room.totalQuestions,
            currentQuestionIndex: room.currentQuestionIndex,
            isRevealed: room.isRevealed,
            studentCount
        });
    });

    router.get("/api/public-courses", async (req, res) => {
        try {
            const queryText = typeof req.query?.q === "string" ? req.query.q.trim() : "";
            const subject = typeof req.query?.subject === "string" ? req.query.subject.trim() : "";
            const userId = typeof req.query?.userId === "string" ? req.query.userId.trim() : "";

            const filter = {};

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

            const publicCourses = courses.map((courseDoc) => {
                const serialized = serializeCourse(courseDoc);
                const isMember = Boolean(
                    userId && serialized.members.some((m) => m.userId === userId)
                );
                const openJoinProposal = userId
                    ? serialized.proposals.find(
                        (p) =>
                            p.type === "join_course" &&
                            p.targetUserId === userId &&
                            p.status === "open"
                    )
                    : null;

                const {
                    inviteCode: _omittedInviteCode,
                    proposals: _omittedProposals,
                    ...safeCourse
                } = serialized;

                return {
                    ...safeCourse,
                    isMember,
                    memberCount: serialized.members.length,
                    hasPendingJoinRequest: Boolean(openJoinProposal),
                    pendingJoinProposalId: openJoinProposal?.id || null
                };
            });

            return res.json({ courses: publicCourses });
        } catch (err) {
            console.error("Failed to fetch public courses:", err);
            return res.status(500).json({ error: "Failed to fetch public courses" });
        }
    });

    router.get("/api/courses/:slug", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.query?.userId === "string" ? req.query.userId.trim() : "";

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const member = isCourseMember(course, userId);
            const serialized = serializeCourse(course);

            if (!member) {
                delete serialized.inviteCode;
                serialized.proposals = serialized.proposals.filter(
                    (p) => p.type === "join_course" && p.targetUserId === userId
                );
            }

            return res.json({
                course: serialized,
                permissions: {
                    isMember: member,
                    canContribute: member
                }
            });
        } catch (err) {
            console.error("Failed to fetch course:", err);
            return res.status(500).json({ error: "Failed to load course" });
        }
    });

    // Direct join via invite link / invite code
    router.post("/api/courses/join", async (req, res) => {
        try {
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const inviteCode = typeof req.body?.inviteCode === "string"
                ? req.body.inviteCode.trim().toUpperCase()
                : "";

            if (!userId || !inviteCode) {
                return res.status(400).json({
                    error: "userId and inviteCode are required"
                });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findOne({ inviteCode });
            if (!course) {
                return res.status(404).json({ error: "Invalid or expired invite code" });
            }

            const alreadyMember = isCourseMember(course, userId);

            if (!alreadyMember) {
                course.members.push({ userId, joinedAt: new Date() });

                // Close any open join proposal for this user since they joined via invite
                for (const prop of course.proposals || []) {
                    if (
                        prop.type === "join_course" &&
                        prop.targetUserId === userId &&
                        prop.status === "open"
                    ) {
                        prop.status = "approved";
                        prop.resolvedAt = new Date();
                    }
                }

                await course.save();
                broadcastCourseUpdate(course, userId, "member_joined");
            }

            return res.json({
                joined: true,
                alreadyMember,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to join collaborative course:", err);
            return res.status(500).json({ error: "Failed to join collaborative course" });
        }
    });

    // Create a new governance proposal (join_course, edit_question, delete_question, delete_topic, edit_course)
    router.post("/api/courses/:slug/proposals", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const type = typeof req.body?.type === "string" ? req.body.type.trim() : "";
            const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

            const allowedTypes = [
                "join_course",
                "edit_question",
                "delete_question",
                "delete_topic",
                "edit_course"
            ];

            if (!userId || !allowedTypes.includes(type)) {
                return res.status(400).json({
                    error: `userId and valid proposal type (${allowedTypes.join(", ")}) are required`
                });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            ensureCourseMembers(course);
            const member = isCourseMember(course, userId);

            // 1. Join Course Request (submitted by non-members)
            if (type === "join_course") {
                if (member) {
                    return res.status(409).json({ error: "You are already a member of this course" });
                }

                const existingOpen = (course.proposals || []).find(
                    (p) =>
                        p.type === "join_course" &&
                        p.targetUserId === userId &&
                        p.status === "open"
                );
                if (existingOpen) {
                    return res.status(409).json({
                        error: "You already have an open request to join this course"
                    });
                }

                const proposal = {
                    id: `prop-${crypto.randomUUID().slice(0, 8)}`,
                    type: "join_course",
                    proposedBy: userId,
                    targetUserId: userId,
                    reason,
                    votes: [],
                    status: "open",
                    createdAt: new Date()
                };

                course.proposals.push(proposal);
                await course.save();
                broadcastCourseUpdate(course, userId, "proposal_created");

                const serialized = serializeCourse(course);
                return res.status(201).json({
                    proposal: serialized.proposals.find((p) => p.id === proposal.id),
                    course: serialized
                });
            }

            // All other proposals require active course membership
            if (!member) {
                return res.status(403).json({
                    error: "Only course members can create edit or deletion proposals"
                });
            }

            const topicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim() : "";
            const questionId = typeof req.body?.questionId === "string"
                ? req.body.questionId.trim()
                : "";

            let proposedQuestion = null;
            let proposedCourseMeta = null;

            if (type === "edit_question" || type === "delete_question") {
                const topic = course.topics.find((t) => t.id === topicId);
                if (!topic) {
                    return res.status(404).json({ error: "Topic not found" });
                }

                const existingQuestion = topic.questions.find((q) => q.id === questionId);
                if (!existingQuestion) {
                    return res.status(404).json({ error: "Question not found" });
                }

                if (type === "edit_question") {
                    const qResult = normalizeQuestion(req.body?.proposedQuestion);
                    if (!qResult || qResult.error) {
                        return res.status(400).json({
                            error: qResult?.error || "proposedQuestion is required"
                        });
                    }
                    proposedQuestion = {
                        id: existingQuestion.id,
                        question: qResult.value.question,
                        options: qResult.value.options
                    };
                }
            }

            if (type === "delete_topic") {
                const topic = course.topics.find((t) => t.id === topicId);
                if (!topic) {
                    return res.status(404).json({ error: "Topic not found" });
                }
            }

            if (type === "edit_course") {
                const nextTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
                const nextSubject = typeof req.body?.subject === "string"
                    ? req.body.subject.trim()
                    : "";

                if (!nextTitle && !nextSubject) {
                    return res.status(400).json({
                        error: "Provide a new title or subject to propose a course update"
                    });
                }

                proposedCourseMeta = {
                    ...(nextTitle ? { title: nextTitle } : {}),
                    ...(nextSubject ? { subject: nextSubject } : {})
                };
            }

            const newProposal = {
                id: `prop-${crypto.randomUUID().slice(0, 8)}`,
                type,
                proposedBy: userId,
                topicId,
                questionId,
                proposedQuestion,
                proposedCourseMeta,
                reason,
                // Proposer automatically casts the first "yes" vote
                votes: [{ userId, choice: "yes", votedAt: new Date() }],
                status: "open",
                createdAt: new Date()
            };

            course.proposals.push(newProposal);
            const savedProposal = course.proposals[course.proposals.length - 1];

            // Auto-resolve immediately if 1-member course
            evaluateProposalMajority(course, savedProposal);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_created");

            const serialized = serializeCourse(course);
            return res.status(201).json({
                proposal: serialized.proposals.find((p) => p.id === newProposal.id),
                course: serialized
            });
        } catch (err) {
            console.error("Failed to create proposal:", err);
            return res.status(500).json({ error: "Failed to create proposal" });
        }
    });

    // Cast or update a majority vote on an open proposal
    router.post("/api/courses/:slug/proposals/:proposalId/vote", async (req, res) => {
        try {
            const { slug, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const choice = typeof req.body?.choice === "string" ? req.body.choice.trim() : "";

            if (!userId || !["yes", "no"].includes(choice)) {
                return res.status(400).json({
                    error: "userId and valid choice ('yes' or 'no') are required"
                });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can vote on proposals"
                });
            }

            const proposal = (course.proposals || []).find((p) => p.id === proposalId);
            if (!proposal) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            if (proposal.status !== "open") {
                return res.status(409).json({
                    error: `This proposal has already been ${proposal.status}`
                });
            }

            const existingVote = proposal.votes.find((v) => v.userId === userId);
            if (existingVote) {
                existingVote.choice = choice;
                existingVote.votedAt = new Date();
            } else {
                proposal.votes.push({
                    userId,
                    choice,
                    votedAt: new Date()
                });
            }

            evaluateProposalMajority(course, proposal);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_voted");

            const serialized = serializeCourse(course);
            return res.json({
                proposal: serialized.proposals.find((p) => p.id === proposalId),
                course: serialized
            });
        } catch (err) {
            console.error("Failed to record vote:", err);
            return res.status(500).json({ error: "Failed to record vote" });
        }
    });

    // Cancel an open proposal created by the current user
    router.delete("/api/courses/:slug/proposals/:proposalId", async (req, res) => {
        try {
            const { slug, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : typeof req.query?.userId === "string"
                    ? req.query.userId.trim()
                    : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can cancel proposals"
                });
            }

            const proposals = Array.isArray(course.proposals) ? course.proposals : [];
            const propIndex = proposals.findIndex((p) => p.id === proposalId);
            if (propIndex === -1) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            const proposal = proposals[propIndex];
            if (proposal.proposedBy !== userId) {
                return res.status(403).json({
                    error: "Only the proposer can cancel this proposal"
                });
            }

            if (proposal.status !== "open") {
                return res.status(409).json({
                    error: `Cannot cancel a proposal that is already ${proposal.status}`
                });
            }

            proposals.splice(propIndex, 1);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_cancelled");

            return res.json({
                cancelled: true,
                cancelledProposalId: proposalId,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to cancel proposal:", err);
            return res.status(500).json({ error: "Failed to cancel proposal" });
        }
    });

    // Create a new collaborative course (creator becomes Member #1)
    router.post("/api/courses", async (req, res) => {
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

                const stampedQuestions = qResult.value.map((q) => ({
                    id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
                    ...q,
                    createdBy: userId
                }));

                topics.push({
                    id: typeof rawTopic?.id === "string" && rawTopic.id.trim()
                        ? rawTopic.id.trim()
                        : `topic-${crypto.randomUUID().slice(0, 8)}`,
                    title: topicTitle,
                    createdBy: userId,
                    questions: stampedQuestions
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
                inviteCode: generateInviteCode(),
                members: [{ userId, joinedAt: new Date() }],
                proposals: [],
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
            console.error("Failed to create course:", err);
            return res.status(500).json({ error: "Failed to create course" });
        }
    });

    // Update course metadata (if 1 member) or topic order (any member)
    router.patch("/api/courses/:slug", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can update this course" });
            }

            const isSoloMember = course.members.length <= 1;

            if (typeof req.body?.title === "string") {
                if (!isSoloMember) {
                    return res.status(403).json({
                        error: "Renaming a multi-member course requires a majority vote proposal"
                    });
                }
                const nextTitle = req.body.title.trim();
                if (!nextTitle) {
                    return res.status(400).json({ error: "title cannot be empty" });
                }
                course.title = nextTitle;
            }

            if (typeof req.body?.subject === "string") {
                if (!isSoloMember) {
                    return res.status(403).json({
                        error: "Changing the subject of a multi-member course requires a majority vote proposal"
                    });
                }
                const nextSubject = req.body.subject.trim();
                if (!nextSubject) {
                    return res.status(400).json({ error: "subject cannot be empty" });
                }
                course.subject = nextSubject;
            }

            if (Array.isArray(req.body?.topics)) {
                const existingTopics = Array.isArray(course.topics) ? course.topics : [];
                const existingTopicsById = new Map(
                    existingTopics.filter((t) => t?.id).map((t) => [t.id, t])
                );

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

                    const existingTopic = rawTopic?.id ? existingTopicsById.get(rawTopic.id) : null;
                    const existingQuestionsById = new Map(
                        (existingTopic?.questions || [])
                            .filter((q) => q?.id)
                            .map((q) => [q.id, q])
                    );

                    const stampedQuestions = qResult.value.map((q) => {
                        const existingQ = q.id ? existingQuestionsById.get(q.id) : null;
                        return {
                            id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
                            ...q,
                            createdBy: existingQ?.createdBy || userId
                        };
                    });

                    nextTopics.push({
                        ...(existingTopic?._id ? { _id: existingTopic._id } : {}),
                        id: typeof rawTopic?.id === "string" && rawTopic.id.trim()
                            ? rawTopic.id.trim()
                            : `topic-${crypto.randomUUID().slice(0, 8)}`,
                        title: topicTitle,
                        createdBy: existingTopic?.createdBy || userId,
                        questions: stampedQuestions
                    });
                }
                course.topics = nextTopics;
            }

            await course.save();
            broadcastCourseUpdate(course, userId, "course_updated");
            return res.json(serializeCourse(course));
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update course:", err);
            return res.status(500).json({ error: "Failed to update course" });
        }
    });

    // Leave course (deletes the course automatically if the last member leaves)
    router.delete("/api/courses/:slug", async (req, res) => {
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

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "You are not a member of this course" });
            }

            course.members = course.members.filter((m) => m.userId !== userId);

            if (course.members.length === 0) {
                await course.deleteOne();
                return res.json({ deleted: true, left: true, slug });
            }

            // Re-evaluate open proposals since total member count decreased
            for (const prop of course.proposals || []) {
                if (prop.status === "open") {
                    evaluateProposalMajority(course, prop);
                }
            }

            await course.save();
            broadcastCourseUpdate(course, userId, "member_left");
            return res.json({
                deleted: false,
                left: true,
                slug,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to leave/delete course:", err);
            return res.status(500).json({ error: "Failed to leave course" });
        }
    });

    // Any member can immediately add a new topic
    router.post("/api/courses/:slug/topics", async (req, res) => {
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

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can add topics"
                });
            }

            const qResult = normalizeQuestionsList(req.body?.questions);
            if (qResult.error) {
                return res.status(400).json({ error: qResult.error });
            }

            const stampedQuestions = qResult.value.map((q) => ({
                id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
                ...q,
                createdBy: userId
            }));

            const newTopic = {
                id: typeof req.body?.id === "string" && req.body.id.trim()
                    ? req.body.id.trim()
                    : `topic-${crypto.randomUUID().slice(0, 8)}`,
                title,
                createdBy: userId,
                questions: stampedQuestions
            };

            course.topics.push(newTopic);
            await course.save();
            broadcastCourseUpdate(course, userId, "topic_created");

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

    // Any member can immediately add new questions to a topic
    router.post("/api/courses/:slug/topics/:topicId/questions", async (req, res) => {
        try {
            const { slug, topicId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can add questions"
                });
            }

            const topic = course.topics.find(
                (t) => t._id?.toString() === topicId || t.id === topicId
            );

            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const incoming = Array.isArray(req.body?.questions)
                ? req.body.questions
                : req.body?.question
                    ? [req.body.question]
                    : [];

            const qResult = normalizeQuestionsList(incoming);
            if (qResult.error) {
                return res.status(400).json({ error: qResult.error });
            }
            if (qResult.value.length === 0) {
                return res.status(400).json({ error: "At least one question is required" });
            }

            const stampedQuestions = qResult.value.map((q) => ({
                id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
                ...q,
                createdBy: userId
            }));

            topic.questions.push(...stampedQuestions);
            await course.save();
            broadcastCourseUpdate(course, userId, "questions_added");

            return res.status(201).json({
                addedQuestions: stampedQuestions,
                topic: topic.toJSON ? topic.toJSON() : topic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to add questions to topic:", err);
            return res.status(500).json({ error: "Failed to add questions" });
        }
    });

    // Direct topic update: members can rename their own topic and edit/delete their own questions;
    // editing/deleting another member's question requires a majority-vote proposal
    router.patch("/api/courses/:slug/topics/:topicId", async (req, res) => {
        try {
            const { slug, topicId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can update topics"
                });
            }

            const topic = course.topics.find(
                (t) => t._id?.toString() === topicId || t.id === topicId
            );

            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            if (typeof req.body?.title === "string") {
                if (topic.createdBy && topic.createdBy !== userId) {
                    return res.status(403).json({
                        error: "Only the topic creator can rename this topic directly"
                    });
                }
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

                const existingQuestions = Array.isArray(topic.questions) ? topic.questions : [];
                const existingById = new Map(
                    existingQuestions
                        .filter((q) => q?.id)
                        .map((q) => [q.id, q])
                );

                const submittedIds = new Set(
                    qResult.value.map((q) => q.id).filter(Boolean)
                );

                // Disallow direct deletion of another member's question (must go through proposal vote)
                for (const existing of existingQuestions) {
                    if (
                        existing?.id &&
                        existing.createdBy &&
                        existing.createdBy !== userId &&
                        !submittedIds.has(existing.id)
                    ) {
                        return res.status(403).json({
                            error: "Deleting another member's question requires a majority vote proposal"
                        });
                    }
                }

                // Disallow direct modification of another member's question (must go through proposal vote)
                for (const incoming of qResult.value) {
                    if (!incoming.id) continue;
                    const existing = existingById.get(incoming.id);
                    if (existing && existing.createdBy && existing.createdBy !== userId) {
                        const samePrompt = existing.question === incoming.question;
                        const sameOptions =
                            JSON.stringify(existing.options || []) ===
                            JSON.stringify(incoming.options || []);

                        if (!samePrompt || !sameOptions) {
                            return res.status(403).json({
                                error: "Editing another member's question requires a majority vote proposal"
                            });
                        }
                    }
                }

                topic.questions = qResult.value.map((q) => {
                    const existing = q.id ? existingById.get(q.id) : null;
                    return {
                        id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
                        ...q,
                        createdBy: existing?.createdBy || userId
                    };
                });
            }

            await course.save();
            broadcastCourseUpdate(course, userId, "topic_updated");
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

    // Direct topic deletion: only allowed for the topic's own creator (otherwise use delete_topic proposal)
    router.delete("/api/courses/:slug/topics/:topicId", async (req, res) => {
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

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can delete topics" });
            }

            const index = course.topics.findIndex(
                (t) => t._id?.toString() === topicId || t.id === topicId
            );

            if (index === -1) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const topic = course.topics[index];
            if (topic.createdBy && topic.createdBy !== userId) {
                return res.status(403).json({
                    error: "Deleting another member's topic requires a majority vote proposal"
                });
            }

            course.topics.splice(index, 1);
            await course.save();
            broadcastCourseUpdate(course, userId, "topic_deleted");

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