import { Course } from "../data/models/Course.js";

export async function getCoursesCatalog() {
    const docs = await Course.find(
        {},
        "slug title subject topics.title topics.questions._id"
    ).lean();

    return docs.map((doc) => ({
        id: doc.slug,
        title: doc.title,
        subject: doc.subject,
        topics: (doc.topics || []).map((topic, idx) => ({
            id: topic._id ? topic._id.toString() : String(idx),
            title: topic.title,
            questionCount: Array.isArray(topic.questions) ? topic.questions.length : 0
        }))
    }));
}

export async function getAvailableCourses({ userId } = {}) {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";

    const visibilityClauses = [{ isCustom: { $ne: true } }, { isCustom: true, isPublic: true }];
    if (cleanUserId) {
        visibilityClauses.push({ isCustom: true, createdBy: cleanUserId });
    }

    const docs = await Course.find({ $or: visibilityClauses }).sort({ isCustom: 1, title: 1 });
    const seenSlugs = new Set();
    const courses = [];

    for (const doc of docs) {
        const course = normalizeCourse(doc);
        if (!course.slug || seenSlugs.has(course.slug)) continue;
        seenSlugs.add(course.slug);
        courses.push(course);
    }

    return courses;
}

export async function generateQuizFromSelections(selections = [], { randomize = true } = {}) {
    if (!Array.isArray(selections) || selections.length === 0) {
        return { title: "", subject: "", questions: [] };
    }

    const courseIds = [...new Set(selections.map((s) => s.courseId).filter(Boolean))];
    const courseDocs = await Course.find({ slug: { $in: courseIds } }).lean();
    const courseMap = new Map(courseDocs.map((c) => [c.slug, c]));

    const assembled = [];

    for (const sel of selections) {
        const course = courseMap.get(sel.courseId);
        if (!course || !Array.isArray(course.topics)) continue;

        const topicIndex = Number(sel.topicIndex);
        if (
            !Number.isInteger(topicIndex) ||
            topicIndex < 0 ||
            topicIndex >= course.topics.length
        ) {
            continue;
        }

        const topic = course.topics[topicIndex];
        if (!topic || !Array.isArray(topic.questions) || topic.questions.length === 0) {
            continue;
        }

        const pool = [...topic.questions];
        if (randomize) {
            for (let i = pool.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [pool[i], pool[j]] = [pool[j], pool[i]];
            }
        }

        const requestedCount = Number(sel.questionCount);
        const count =
            Number.isFinite(requestedCount) && requestedCount > 0
                ? Math.max(1, Math.min(Math.floor(requestedCount), pool.length))
                : pool.length;

        const picked = pool.slice(0, count).map((q, qIdx) => ({
            id: q._id ? q._id.toString() : `q_${topicIndex}_${qIdx}`,
            courseId: course.slug,
            courseTitle: course.title,
            subject: course.subject,
            topicTitle: topic.title,
            question: q.question,
            options: q.options
        }));

        assembled.push(...picked);
    }

    if (assembled.length === 0) {
        return { title: "", subject: "", questions: [] };
    }

    const uniqueCourses = [...new Set(assembled.map((q) => q.courseTitle).filter(Boolean))];
    const uniqueSubjects = [...new Set(assembled.map((q) => q.subject).filter(Boolean))];

    return {
        title: uniqueCourses.length === 1 ? uniqueCourses[0] : "Multi-Course Quiz",
        subject: uniqueSubjects.join(", "),
        questions: assembled
    };
}