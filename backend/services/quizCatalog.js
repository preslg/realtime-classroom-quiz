import { Course } from "../data/models/Course.js";

/**
 * Returns a shuffled copy of an array using the Fisher-Yates algorithm.
 */
function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * Normalizes course members from `members`, falling back to `createdBy`
 * only if `members` is empty, while deduplicating by `userId`.
 */
export function getNormalizedMembers(rawCourse) {
    const seen = new Set();
    const members = [];

    const addMember = (entry, fallbackDate = null) => {
        const uid = typeof entry?.userId === "string" ? entry.userId.trim() : "";
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        members.push({ userId: uid, joinedAt: entry?.joinedAt || fallbackDate });
    };

    for (const m of rawCourse?.members || []) {
        addMember(m);
    }

    if (
        members.length === 0 &&
        typeof rawCourse?.createdBy === "string" &&
        rawCourse.createdBy.trim()
    ) {
        addMember(
            { userId: rawCourse.createdBy.trim(), joinedAt: rawCourse.createdAt || null },
            rawCourse.createdAt || null
        );
    }

    return members;
}

/**
 * Builds a MongoDB `$match` filter for `CourseSelector` using fields present
 * on `courseSchema` (`members.userId` and `subject`).
 */
function buildSelectorMatchFilter({ userId = "", scope = "all", subject = "" }) {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    const cleanScope = scope === "mine" ? "mine" : "all";
    const cleanSubject = typeof subject === "string" ? subject.trim() : "";
    const conditions = [];

    // Filter to courses where `cleanUserId` is currently a member when scope="mine"
    if (cleanScope === "mine" && cleanUserId) {
        conditions.push({ "members.userId": cleanUserId });
    }

    // Case-insensitive subject match in MongoDB when a subject filter is selected
    if (cleanSubject) {
        const escaped = cleanSubject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        conditions.push({
            subject: new RegExp(`^${escaped}$`, "i")
        });
    }

    if (conditions.length === 0) return {};
    if (conditions.length === 1) return conditions[0];
    return { $and: conditions };
}

/**
 * Queries MongoDB with an aggregation pipeline so filtering and per-topic
 * question counting happen on the server, projecting only fields needed by
 * `CourseSelector` (`_id`, `slug`, `title`, `subject`, `createdBy`, `members.userId`,
 * and per-topic `id`, `title`, `questionCount`).
 */
export async function getCourseSelectorCatalog({
    userId = "",
    scope = "all",
    subject = ""
} = {}) {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    const matchFilter = buildSelectorMatchFilter({
        userId: cleanUserId,
        scope,
        subject
    });

    const docs = await Course.aggregate([
        { $match: matchFilter },
        { $sort: { title: 1 } },
        {
            $project: {
                _id: 1,
                slug: 1,
                title: 1,
                subject: 1,
                createdBy: 1,
                "members.userId": 1,
                // Compute questionCount per topic on the server without sending question options/explanations
                topics: {
                    $map: {
                        input: { $ifNull: ["$topics", []] },
                        as: "topic",
                        in: {
                            id: "$$topic.id",
                            title: "$$topic.title",
                            questionCount: {
                                $size: { $ifNull: ["$$topic.questions", []] }
                            }
                        }
                    }
                }
            }
        }
    ]);

    const seenSlugs = new Set();
    const courses = [];
    const subjectSet = new Set();

    for (const doc of docs) {
        const slug = doc.slug || (doc._id ? doc._id.toString() : "");
        if (!slug || seenSlugs.has(slug)) continue;
        seenSlugs.add(slug);

        const normalizedMembers = getNormalizedMembers(doc);
        const isMember = Boolean(
            cleanUserId && normalizedMembers.some((m) => m.userId === cleanUserId)
        );

        if (scope === "mine" && cleanUserId && !isMember) {
            continue;
        }

        if (typeof doc.subject === "string" && doc.subject.trim()) {
            subjectSet.add(doc.subject.trim());
        }

        courses.push({
            id: slug,
            slug,
            title: doc.title || "",
            subject: doc.subject || "",
            createdBy: doc.createdBy || "",
            isMember,
            topics: (doc.topics || []).map((t, idx) => ({
                id: t.id || String(idx),
                title: t.title || "",
                questionCount: Number(t.questionCount) || 0
            }))
        });
    }

    const subjects = Array.from(subjectSet).sort((a, b) => a.localeCompare(b));

    return { courses, subjects };
}

/**
 * Serializes a Mongoose course document (or plain object) into a consistent API shape,
 * including computed vote tallies and majority thresholds for each proposal.
 */
export function serializeCourse(courseDoc) {
    if (!courseDoc) return null;

    const raw =
        typeof courseDoc.toObject === "function"
            ? courseDoc.toObject({ depopulate: true })
            : { ...courseDoc };

    const slug = raw.slug || (raw._id ? raw._id.toString() : "");
    const members = getNormalizedMembers(raw);
    const memberCount = Math.max(1, members.length);
    const requiredYes = Math.floor(memberCount / 2) + 1;

    const topics = (raw.topics || []).map((topic, tIdx) => ({
        id: topic.id || (topic._id ? topic._id.toString() : `topic-${tIdx + 1}`),
        title: topic.title || "",
        createdBy: topic.createdBy || "",
        questions: (topic.questions || []).map((q, qIdx) => ({
            id: q.id || (q._id ? q._id.toString() : `q-${tIdx + 1}-${qIdx + 1}`),
            question: q.question || "",
            createdBy: q.createdBy || "",
            options: (q.options || []).map((opt, oIdx) => ({
                id: opt.id || `opt-${oIdx + 1}`,
                text: opt.text || "",
                isCorrect: Boolean(opt.isCorrect),
                explanation: opt.explanation || ""
            }))
        }))
    }));

    const proposals = (raw.proposals || []).map((prop) => {
        const votes = (prop.votes || []).map((v) => ({
            userId: v.userId || "",
            choice: v.choice || "yes",
            votedAt: v.votedAt || null
        }));

        return {
            id: prop.id || "",
            type: prop.type || "",
            proposedBy: prop.proposedBy || "",
            targetUserId: prop.targetUserId || "",
            topicId: prop.topicId || "",
            questionId: prop.questionId || "",
            proposedQuestion: prop.proposedQuestion || null,
            proposedCourseMeta: prop.proposedCourseMeta || null,
            reason: prop.reason || "",
            votes,
            yesCount: votes.filter((v) => v.choice === "yes").length,
            noCount: votes.filter((v) => v.choice === "no").length,
            requiredYes,
            memberCount,
            status: prop.status || "open",
            createdAt: prop.createdAt || null,
            resolvedAt: prop.resolvedAt || null
        };
    });

    return {
        id: slug,
        slug,
        title: raw.title || "",
        subject: raw.subject || "",
        createdBy: raw.createdBy || "",
        inviteCode: raw.inviteCode || "",
        members,
        proposals,
        topics,
        createdAt: raw.createdAt || null,
        updatedAt: raw.updatedAt || null
    };
}

/**
 * Fetches collaborative courses for a specific member (`MyCoursesPage`),
 * filtering in MongoDB on `members.userId` and attaching proposal/vote counts,
 * member counts, question totals, and invite codes.
 */
export async function getMyCollaborativeCourses(userId = "") {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    if (!cleanUserId) return [];

    // Query MongoDB directly by `members.userId` matching `courseSchema`
    const docs = await Course.find({ "members.userId": cleanUserId }).sort({
        updatedAt: -1,
        title: 1
    });

    const seenSlugs = new Set();
    const result = [];

    for (const doc of docs) {
        const serialized = serializeCourse(doc);
        if (!serialized?.slug || seenSlugs.has(serialized.slug)) continue;

        const isMember = serialized.members.some((m) => m.userId === cleanUserId);
        if (!isMember) continue;

        seenSlugs.add(serialized.slug);

        const openProposals = serialized.proposals.filter((p) => p.status === "open");
        const totalVotesCast = serialized.proposals.reduce(
            (sum, p) => sum + (Array.isArray(p.votes) ? p.votes.length : 0),
            0
        );
        const questionTotal = serialized.topics.reduce(
            (sum, t) => sum + (Array.isArray(t.questions) ? t.questions.length : 0),
            0
        );

        result.push({
            ...serialized,
            isMember: true,
            memberCount: serialized.members.length,
            openProposalCount: openProposals.length,
            totalVotesCast,
            questionTotal
        });
    }

    return result;
}

/**
 * Queries only the selected courses from MongoDB and builds a quiz question list.
 */
export async function generateQuizFromSelections(
    selections = [],
    { randomize = true, maxQuestions = null } = {}
) {
    const items = Array.isArray(selections) ? selections : [];

    const courseIds = [
        ...new Set(
            items
                .map((s) => (typeof s?.courseId === "string" ? s.courseId.trim() : ""))
                .filter(Boolean)
        )
    ];

    if (courseIds.length === 0) {
        return { title: "Practice Quiz", subject: "General", questions: [] };
    }

    const docs = await Course.find({ slug: { $in: courseIds } });
    const courseById = new Map();
    for (const doc of docs) {
        const serialized = serializeCourse(doc);
        if (serialized?.slug && !courseById.has(serialized.slug)) {
            courseById.set(serialized.slug, serialized);
        }
    }

    const collectedQuestions = [];
    const selectedTitles = [];
    const selectedSubjects = new Set();

    for (const selection of items) {
        const courseId = typeof selection?.courseId === "string" ? selection.courseId.trim() : "";
        const course = courseById.get(courseId);
        if (!course) continue;

        selectedTitles.push(course.title);
        if (course.subject) {
            selectedSubjects.add(course.subject);
        }

        const requestedTopicIds = Array.isArray(selection?.topicIds)
            ? new Set(selection.topicIds.map(String))
            : null;
        const topicIdx =
            Number.isInteger(Number(selection?.topicIndex)) && Number(selection?.topicIndex) >= 0
                ? Number(selection?.topicIndex)
                : null;

        const matchedTopics = (course.topics || []).filter((topic, idx) => {
            if (requestedTopicIds) return requestedTopicIds.has(String(topic.id));
            if (topicIdx !== null) return idx === topicIdx;
            return true;
        });

        const selectionQuestions = matchedTopics.flatMap((topic) =>
            (topic.questions || []).map((q) => ({
                id: q.id,
                courseSlug: course.slug,
                courseTitle: course.title,
                topicId: topic.id,
                topicTitle: topic.title,
                createdBy: q.createdBy || "",
                question: q.question,
                options: (q.options || []).map((opt) => ({
                    id: opt.id,
                    text: opt.text,
                    isCorrect: Boolean(opt.isCorrect),
                    explanation: opt.explanation || ""
                }))
            }))
        );

        const orderedQuestions = randomize ? shuffleArray(selectionQuestions) : selectionQuestions;
        const limit =
            Number(selection?.questionCount) > 0
                ? Math.floor(Number(selection.questionCount))
                : null;

        collectedQuestions.push(limit !== null ? orderedQuestions.slice(0, limit) : orderedQuestions);
    }

    let finalQuestions = collectedQuestions.flat();
    if (randomize) {
        finalQuestions = shuffleArray(finalQuestions);
    }

    const cap = Number(maxQuestions) > 0 ? Math.floor(Number(maxQuestions)) : null;
    if (cap !== null) {
        finalQuestions = finalQuestions.slice(0, cap);
    }

    const uniqueTitles = [...new Set(selectedTitles)];
    const title =
        uniqueTitles.length === 1
            ? uniqueTitles[0]
            : uniqueTitles.length > 1
                ? `${uniqueTitles[0]} + ${uniqueTitles.length - 1} more`
                : "Practice Quiz";

    const subject =
        selectedSubjects.size === 1
            ? [...selectedSubjects][0]
            : selectedSubjects.size > 1
                ? "Mixed Subjects"
                : "General";

    return {
        title,
        subject,
        questions: finalQuestions
    };
}