import mongoose from "mongoose";
import { Course } from "../data/models/Course.js";

function toObjectIdIfValid(value) {
    if (!value) return null;
    const str = typeof value === "object" && value._id ? String(value._id).trim() : String(value).trim();
    if (!str || !mongoose.Types.ObjectId.isValid(str)) return null;
    return new mongoose.Types.ObjectId(str);
}

function serializeTaxonomyRef(ref) {
    if (!ref) return null;
    if (typeof ref === "object" && ref._id) {
        return {
            _id: String(ref._id),
            name: ref.name || "",
            ...(ref.departmentId ? { departmentId: String(ref.departmentId) } : {})
        };
    }
    const idStr = String(ref).trim();
    return idStr ? idStr : null;
}

/**
 * Returns a shuffled copy of an array using the Fisher-Yates algorithm.
 *
 * @template T
 * @param {Array<T>} items - Source array.
 * @returns {Array<T>} Shuffled shallow copy.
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
 * Builds a MongoDB `$match` filter for `getCourseSelectorCatalog`.
 *
 * @param {object} [params]
 * @param {string} [params.userId=""] - Member user ID used when `scope === "mine"`.
 * @param {"all"|"mine"} [params.scope="all"] - Catalog filter scope.
 * @param {string|null} [params.disciplineId=null] - Optional Discipline `_id` filter.
 * @param {string|null} [params.departmentId=null] - Optional Department `_id` filter.
 * @returns {object} MongoDB query filter.
 */
function buildSelectorMatchFilter({
    userId = "",
    scope = "all",
    disciplineId = null,
    departmentId = null
}) {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    const cleanScope = scope === "mine" ? "mine" : "all";
    const discObjectId = toObjectIdIfValid(disciplineId);
    const deptObjectId = toObjectIdIfValid(departmentId);
    const conditions = [];

    if (cleanScope === "mine" && cleanUserId) {
        conditions.push({ "members.userId": cleanUserId });
    }

    if (discObjectId) {
        conditions.push({ disciplineId: discObjectId });
    }

    if (deptObjectId) {
        conditions.push({ departmentId: deptObjectId });
    }

    if (conditions.length === 0) return {};
    if (conditions.length === 1) return conditions[0];
    return { $and: conditions };
}

/**
 * Queries MongoDB with an aggregation pipeline so scope/taxonomy filtering and
 * per-topic question counts run on the server for `CourseSelector`.
 *
 * @param {object} [params]
 * @param {string} [params.userId=""] - Optional user ID to compute `isMember` and filter `"mine"`.
 * @param {"all"|"mine"} [params.scope="all"] - `"all"` or `"mine"`.
 * @param {string|null} [params.disciplineId=null] - Optional Discipline `_id` filter.
 * @param {string|null} [params.departmentId=null] - Optional Department `_id` filter.
 * @returns {Promise<{courses: Array<object>}>}
 */
export async function getCourseSelectorCatalog({
    userId = "",
    scope = "all",
    disciplineId = null,
    departmentId = null
} = {}) {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    const matchFilter = buildSelectorMatchFilter({
        userId: cleanUserId,
        scope,
        disciplineId,
        departmentId
    });

    const docs = await Course.aggregate([
        { $match: matchFilter },
        { $sort: { title: 1 } },
        {
            $lookup: {
                from: "disciplines",
                localField: "disciplineId",
                foreignField: "_id",
                as: "disciplineDoc"
            }
        },
        {
            $lookup: {
                from: "departments",
                localField: "departmentId",
                foreignField: "_id",
                as: "departmentDoc"
            }
        },
        {
            $project: {
                _id: 1,
                title: 1,
                disciplineId: 1,
                departmentId: 1,
                discipline: { $arrayElemAt: ["$disciplineDoc", 0] },
                department: { $arrayElemAt: ["$departmentDoc", 0] },
                createdBy: 1,
                "members.userId": 1,
                topics: {
                    $map: {
                        input: { $ifNull: ["$topics", []] },
                        as: "topic",
                        in: {
                            _id: "$$topic._id",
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

    const courses = docs.map((doc) => {
        const members = doc.members || [];
        const isMember = Boolean(cleanUserId && members.some((m) => m.userId === cleanUserId));

        return {
            _id: doc._id.toString(),
            title: doc.title || "",
            disciplineId: doc.disciplineId ? String(doc.disciplineId) : null,
            departmentId: doc.departmentId ? String(doc.departmentId) : null,
            discipline: doc.discipline
                ? {
                    _id: String(doc.discipline._id),
                    name: doc.discipline.name || ""
                }
                : null,
            department: doc.department
                ? {
                    _id: String(doc.department._id),
                    name: doc.department.name || ""
                }
                : null,
            createdBy: doc.createdBy || "",
            isMember,
            topics: (doc.topics || []).map((t) => ({
                _id: t._id.toString(),
                title: t.title || "",
                questionCount: Number(t.questionCount) || 0
            }))
        };
    });

    return { courses };
}

/**
 * Serializes a `Course` document or plain object using stringified `_id`s and
 * computed proposal vote tallies. Preserves populated taxonomy objects when
 * present, or raw IDs / null when unpopulated or unset.
 *
 * @param {object|null} courseDoc - Mongoose `Course` document or plain object.
 * @returns {object|null}
 */
export function serializeCourse(courseDoc) {
    if (!courseDoc) return null;

    const raw =
        typeof courseDoc.toObject === "function"
            ? courseDoc.toObject()
            : { ...courseDoc };

    const members = (raw.members || []).map((m) => ({
        userId: m.userId || "",
        joinedAt: m.joinedAt || null
    }));
    const memberCount = Math.max(1, members.length);
    const requiredYes = Math.floor(memberCount / 2) + 1;

    const topics = (raw.topics || []).map((topic) => ({
        _id: topic._id.toString(),
        title: topic.title || "",
        createdBy: topic.createdBy || "",
        questions: (topic.questions || []).map((q) => ({
            _id: q._id.toString(),
            question: q.question || "",
            createdBy: q.createdBy || "",
            options: (q.options || []).map((opt) => ({
                _id: opt._id.toString(),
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
            _id: prop._id.toString(),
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
        _id: raw._id.toString(),
        title: raw.title || "",
        disciplineId: serializeTaxonomyRef(raw.disciplineId),
        departmentId: serializeTaxonomyRef(raw.departmentId),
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
 * Fetches collaborative courses where `userId` is a member, including proposal,
 * vote, member, and question summary counts.
 *
 * @param {string} [userId=""] - Member user ID.
 * @returns {Promise<Array<object>>}
 */
export async function getMyCollaborativeCourses(userId = "") {
    const cleanUserId = typeof userId === "string" ? userId.trim() : "";
    if (!cleanUserId) return [];

    const docs = await Course.find({ "members.userId": cleanUserId })
        .populate("disciplineId", "name departmentId")
        .populate("departmentId", "name")
        .sort({
            updatedAt: -1,
            title: 1
        });

    return docs.map((doc) => {
        const serialized = serializeCourse(doc);
        const openProposalCount = serialized.proposals.filter((p) => p.status === "open").length;
        const totalVotesCast = serialized.proposals.reduce(
            (sum, p) => sum + p.votes.length,
            0
        );
        const questionTotal = serialized.topics.reduce(
            (sum, t) => sum + t.questions.length,
            0
        );

        return {
            ...serialized,
            isMember: true,
            memberCount: serialized.members.length,
            openProposalCount,
            totalVotesCast,
            questionTotal
        };
    });
}

/**
 * Builds a quiz question set from selected course `_id`s and topic filters.
 *
 * @param {Array<{
 *   courseId: string,
 *   topicIds?: Array<string>,
 *   topicIndex?: number,
 *   questionCount?: number
 * }>} [selections=[]] - Course and topic selections.
 * @param {object} [options]
 * @param {boolean} [options.randomize=true] - Shuffle questions within selections and overall.
 * @param {number|null} [options.maxQuestions=null] - Optional maximum total questions returned.
 * @returns {Promise<{title: string, disciplineId: string|null, departmentId: string|null, questions: Array<object>}>}
 */
export async function generateQuizFromSelections(
    selections = [],
    { randomize = true, maxQuestions = null } = {}
) {
    const items = Array.isArray(selections) ? selections : [];

    const objectIds = [
        ...new Set(
            items
                .map((s) => (typeof s?.courseId === "string" ? s.courseId.trim() : ""))
                .filter((id) => mongoose.Types.ObjectId.isValid(id))
        )
    ].map((id) => new mongoose.Types.ObjectId(id));

    if (objectIds.length === 0) {
        return {
            title: "Practice Quiz",
            disciplineId: null,
            departmentId: null,
            questions: []
        };
    }

    const docs = await Course.find({ _id: { $in: objectIds } });
    const courseById = new Map(
        docs.map((doc) => {
            const serialized = serializeCourse(doc);
            return [serialized._id, serialized];
        })
    );

    const collectedQuestions = [];
    const selectedTitles = [];
    const selectedDisciplineIds = new Set();
    const selectedDepartmentIds = new Set();

    for (const selection of items) {
        const courseId = typeof selection?.courseId === "string" ? selection.courseId.trim() : "";
        const course = courseById.get(courseId);
        if (!course) continue;

        selectedTitles.push(course.title);

        const discId =
            typeof course.disciplineId === "object"
                ? course.disciplineId?._id
                : course.disciplineId;
        if (discId) {
            selectedDisciplineIds.add(String(discId));
        }

        const deptId =
            typeof course.departmentId === "object"
                ? course.departmentId?._id
                : course.departmentId;
        if (deptId) {
            selectedDepartmentIds.add(String(deptId));
        }

        const requestedTopicIds = Array.isArray(selection?.topicIds)
            ? new Set(selection.topicIds.map(String))
            : null;
        const topicIdx =
            Number.isInteger(Number(selection?.topicIndex)) && Number(selection?.topicIndex) >= 0
                ? Number(selection?.topicIndex)
                : null;

        const matchedTopics = (course.topics || []).filter((topic, idx) => {
            if (requestedTopicIds) return requestedTopicIds.has(topic._id);
            if (topicIdx !== null) return idx === topicIdx;
            return true;
        });

        const selectionQuestions = matchedTopics.flatMap((topic) =>
            (topic.questions || []).map((q) => ({
                _id: q._id,
                courseId: course._id,
                courseTitle: course.title,
                topicId: topic._id,
                topicTitle: topic.title,
                createdBy: q.createdBy || "",
                question: q.question,
                options: (q.options || []).map((opt) => ({
                    _id: opt._id,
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

    const disciplineId =
        selectedDisciplineIds.size === 1 ? [...selectedDisciplineIds][0] : null;
    const departmentId =
        selectedDepartmentIds.size === 1 ? [...selectedDepartmentIds][0] : null;

    return {
        title,
        disciplineId,
        departmentId,
        questions: finalQuestions
    };
}