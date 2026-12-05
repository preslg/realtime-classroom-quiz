import { Course } from "../data/models/Course.js";

function shuffleArray(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function getNormalizedMembers(rawCourse) {
    const seen = new Set();
    const members = [];

    if (Array.isArray(rawCourse?.members)) {
        for (const m of rawCourse.members) {
            const uid = typeof m?.userId === "string" ? m.userId.trim() : "";
            if (!uid || seen.has(uid)) continue;
            seen.add(uid);
            members.push({ userId: uid, joinedAt: m.joinedAt || null });
        }
    }

    // Backwards compatibility for documents created before `members` existed
    if (members.length === 0 && typeof rawCourse?.createdBy === "string" && rawCourse.createdBy.trim()) {
        const creatorId = rawCourse.createdBy.trim();
        seen.add(creatorId);
        members.push({ userId: creatorId, joinedAt: rawCourse.createdAt || null });
    }

    if (Array.isArray(rawCourse?.collaborators)) {
        for (const c of rawCourse.collaborators) {
            const uid = typeof c?.userId === "string" ? c.userId.trim() : "";
            if (!uid || seen.has(uid)) continue;
            seen.add(uid);
            members.push({ userId: uid, joinedAt: c.joinedAt || null });
        }
    }

    return members;
}

export function serializeCourse(courseDoc) {
    if (!courseDoc) return null;

    const raw = typeof courseDoc.toObject === "function"
        ? courseDoc.toObject({ depopulate: true })
        : { ...courseDoc };

    const slug = raw.slug || (raw._id ? raw._id.toString() : "");
    const members = getNormalizedMembers(raw);
    const memberCount = Math.max(1, members.length);
    const requiredYes = Math.floor(memberCount / 2) + 1;

    const topics = Array.isArray(raw.topics)
        ? raw.topics.map((topic, tIdx) => ({
            id: topic.id || (topic._id ? topic._id.toString() : `topic-${tIdx + 1}`),
            title: topic.title || "",
            createdBy: topic.createdBy || "",
            questions: Array.isArray(topic.questions)
                ? topic.questions.map((q, qIdx) => ({
                    id: q.id || (q._id ? q._id.toString() : `q-${tIdx + 1}-${qIdx + 1}`),
                    question: q.question || "",
                    createdBy: q.createdBy || "",
                    options: Array.isArray(q.options)
                        ? q.options.map((opt, oIdx) => ({
                            id: opt.id || `opt-${oIdx + 1}`,
                            text: opt.text || "",
                            isCorrect: Boolean(opt.isCorrect),
                            explanation: opt.explanation || ""
                        }))
                        : []
                }))
                : []
        }))
        : [];

    const proposals = Array.isArray(raw.proposals)
        ? raw.proposals.map((prop) => {
            const votes = Array.isArray(prop.votes)
                ? prop.votes.map((v) => ({
                    userId: v.userId || "",
                    choice: v.choice || "yes",
                    votedAt: v.votedAt || null
                }))
                : [];

            const yesCount = votes.filter((v) => v.choice === "yes").length;
            const noCount = votes.filter((v) => v.choice === "no").length;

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
                yesCount,
                noCount,
                requiredYes,
                memberCount,
                status: prop.status || "open",
                createdAt: prop.createdAt || null,
                resolvedAt: prop.resolvedAt || null
            };
        })
        : [];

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
                questionCount: Array.isArray(topic.questions) ? topic.questions.length : 0
            }))
        };
    });
}

export async function generateQuizFromSelections(selections = [], { randomize = true } = {}) {
    const availableCourses = await getAvailableCourses();
    const courseBySlug = new Map(
        availableCourses.map((course) => [course.slug, course])
    );

    const collectedQuestions = [];
    const selectedTitles = [];
    const selectedSubjects = new Set();

    for (const selection of selections) {
        const courseSlug = typeof selection === "string"
            ? selection.trim()
            : typeof selection?.courseSlug === "string"
                ? selection.courseSlug.trim()
                : typeof selection?.slug === "string"
                    ? selection.slug.trim()
                    : "";

        if (!courseSlug) continue;
        const course = courseBySlug.get(courseSlug);
        if (!course) continue;

        selectedTitles.push(course.title);
        if (course.subject) {
            selectedSubjects.add(course.subject);
        }

        const requestedTopicIds = Array.isArray(selection?.topicIds)
            ? new Set(selection.topicIds.map(String))
            : null;

        for (const topic of course.topics || []) {
            if (requestedTopicIds && !requestedTopicIds.has(String(topic.id))) {
                continue;
            }

            for (const q of topic.questions || []) {
                collectedQuestions.push({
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
                });
            }
        }
    }

    const finalQuestions = randomize
        ? shuffleArray(collectedQuestions)
        : collectedQuestions;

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