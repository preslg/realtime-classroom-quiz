import { Course } from "../data/models/Course.js";

/**
 * Returns a shuffled copy of an array using the Fisher-Yates algorithm.
 * @template T
 * @param {T[]} items
 * @returns {T[]}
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
 * Normalizes course members from `members`, falling back to `createdBy` or
 * legacy `collaborators` while deduplicating by `userId`.
 * @param {Record<string, any>} rawCourse
 * @returns {Array<{ userId: string, joinedAt: Date | string | null }>}
 */
export function getNormalizedMembers(rawCourse) {
    const seen = new Set();
    const members = [];

    const addMember = (entry, fallbackDate = null) => {
        const uid = typeof entry?.userId === "string" ? entry.userId.trim() : "";
        if (!uid || seen.has(uid)) return;
        seen.add(uid);
        members.push({ userId: uid, joinedAt: entry.joinedAt || fallbackDate });
    };

    for (const m of rawCourse?.members || []) {
        addMember(m);
    }

    if (members.length === 0 && typeof rawCourse?.createdBy === "string" && rawCourse.createdBy.trim()) {
        addMember(
            { userId: rawCourse.createdBy.trim(), joinedAt: rawCourse.createdAt || null },
            rawCourse.createdAt || null
        );
    }

    for (const c of rawCourse?.collaborators || []) {
        addMember(c);
    }

    return members;
}

/**
 * Serializes a Mongoose course document (or plain object) into a consistent API shape,
 * including computed vote tallies and majority thresholds for each proposal.
 * @param {Record<string, any> | null | undefined} courseDoc
 * @returns {Record<string, any> | null}
 */
export function serializeCourse(courseDoc) {
    if (!courseDoc) return null;

    const raw = typeof courseDoc.toObject === "function"
        ? courseDoc.toObject({ depopulate: true })
        : { ...courseDoc };

    const slug = raw.slug || (raw._id ? raw._id.toString() : "");
    const members = getNormalizedMembers(raw);
    const memberCount = Math.max(1, members.length);
    const requiredYes = Math.floor(memberCount / 2) + 1;

    // Normalize nested topics, questions, and answer options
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

    // Attach vote counts and majority requirements to each proposal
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
 * Fetches all courses sorted by title and deduplicates them by slug.
 * @param {{ userId?: string }} [options]
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function getAvailableCourses({ userId } = {}) {
    void userId;
    const docs = await Course.find({}).sort({ title: 1 });
    const seenSlugs = new Set();
    const courses = [];

    for (const doc of docs) {
        const serialized = serializeCourse(doc);
        if (!serialized?.slug || seenSlugs.has(serialized.slug)) continue;
        seenSlugs.add(serialized.slug);
        courses.push(serialized);
    }

    return courses;
}

/**
 * Formats serialized courses for catalog/listing views, hiding sensitive member data
 * (`inviteCode`, `proposals`) from non-members.
 * @param {Array<Record<string, any>>} [courses]
 * @param {string} [requestingUserId]
 * @returns {Array<Record<string, any>>}
 */
export function formatCoursesForCatalog(courses = [], requestingUserId = "") {
    const cleanUserId = typeof requestingUserId === "string" ? requestingUserId.trim() : "";

    return courses.map((course) => {
        const serialized = serializeCourse(course);
        const slug = serialized.slug || serialized.id;
        const isMember = Boolean(
            cleanUserId && serialized.members.some((m) => m.userId === cleanUserId)
        );
        const openProposals = serialized.proposals.filter((p) => p.status === "open");

        return {
            id: slug,
            slug,
            title: serialized.title,
            subject: serialized.subject,
            createdBy: serialized.createdBy,
            isMember,
            memberCount: serialized.members.length,
            members: serialized.members,
            openProposalCount: openProposals.length,
            ...(isMember ? { inviteCode: serialized.inviteCode } : {}),
            ...(isMember ? { proposals: serialized.proposals } : {}),
            topics: serialized.topics.map((topic, idx) => ({
                id: topic.id || String(idx),
                title: topic.title,
                createdBy: topic.createdBy,
                questionCount: topic.questions.length
            }))
        };
    });
}

/**
 * @typedef {Object} QuizSelection
 * @property {string} courseId - Course slug identifier (e.g., `"testologia"`).
 * @property {number} [topicIndex] - Zero-based index of the target topic within `course.topics`.
 * @property {string[]} [topicIds] - Optional list of topic IDs to include instead of `topicIndex`.
 * @property {number} [questionCount] - Maximum number of questions to draw for this selection.
 */

/**
 * Queries only the selected courses from MongoDB and builds a quiz question list.
 * @param {QuizSelection[]} [selections]
 * @param {{ randomize?: boolean, maxQuestions?: number | null }} [options]
 * @returns {Promise<{ title: string, subject: string, questions: Array<Record<string, any>> }>}
 */
export async function generateQuizFromSelections(
    selections = [],
    { randomize = true, maxQuestions = null } = {}
) {
    const items = Array.isArray(selections) ? selections : [];

    // Collect unique course slugs upfront so MongoDB only loads matching courses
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

    // Filter topics and cap question count per selection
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
        const topicIdx = Number.isInteger(Number(selection?.topicIndex)) && Number(selection?.topicIndex) >= 0
            ? Number(selection.topicIndex)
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
        const limit = Number(selection?.questionCount) > 0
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
    const title = uniqueTitles.length === 1
        ? uniqueTitles[0]
        : uniqueTitles.length > 1
            ? `${uniqueTitles[0]} + ${uniqueTitles.length - 1} more`
            : "Practice Quiz";

    const subject = selectedSubjects.size === 1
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