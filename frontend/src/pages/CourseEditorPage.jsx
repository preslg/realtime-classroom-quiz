import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Form, Input, Modal, Spin, Typography, message } from "antd";
import { ArrowLeftOutlined, LockOutlined, PlusOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";
import CourseTopBar from "../components/CourseEditor/CourseTopBar";
import CourseHeaderCard from "../components/CourseEditor/CourseHeaderCard";
import ProposalsSection from "../components/CourseEditor/ProposalsSection";
import TopicsSection from "../components/CourseEditor/TopicsSection";
import TopicModal from "../components/CourseEditor/TopicModal";
import QuestionModal from "../components/CourseEditor/QuestionModal";
import DeleteProposalModal from "../components/CourseEditor/DeleteProposalModal";

const { Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

async function parseJsonSafe(res) {
    const text = await res.text();
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        throw new Error(
            `Server returned non-JSON (${res.status}). Check that the API route exists on ${API_BASE}.`
        );
    }
}

function getDisciplineId(ref) {
    if (!ref) return undefined;
    if (typeof ref === "object") {
        const idStr = ref._id != null ? String(ref._id).trim() : "";
        return idStr || undefined;
    }
    const str = String(ref).trim();
    return str || undefined;
}

function createEmptyQuestionFormValues() {
    return {
        question: "",
        correctIndex: 0,
        options: [
            { text: "", explanation: "" },
            { text: "", explanation: "" }
        ]
    };
}

function questionToFormValues(question) {
    const rawOptions = Array.isArray(question?.options) ? question.options : [];
    const correctIdx = Math.max(
        0,
        rawOptions.findIndex((o) => Boolean(o?.isCorrect))
    );

    const options =
        rawOptions.length >= 2
            ? rawOptions.map((o) => ({
                _id: o._id,
                text: o.text || "",
                explanation: o.explanation || ""
            }))
            : createEmptyQuestionFormValues().options;

    return {
        question: question?.question || "",
        correctIndex: correctIdx,
        options
    };
}

/**
 * Typeahead discipline selector for optional course discipline editing.
 * Shows the create option only when the typed filter matches zero disciplines.
 */
function DisciplineEditorCombobox({
    apiBase,
    disciplines,
    onDisciplineCreated,
    value,
    onChange,
    isBg
}) {
    const [open, setOpen] = useState(false);
    const [filterText, setFilterText] = useState("");
    const [creating, setCreating] = useState(false);

    const selectedDiscipline = useMemo(() => {
        if (!value) return null;
        return disciplines.find((d) => String(d._id) === String(value)) || null;
    }, [disciplines, value]);

    const trimmedFilter = filterText.trim();

    const filteredDisciplines = useMemo(() => {
        if (!trimmedFilter) return disciplines;
        const needle = trimmedFilter.toLowerCase();
        return disciplines.filter((d) =>
            String(d?.name || "").toLowerCase().includes(needle)
        );
    }, [disciplines, trimmedFilter]);

    const showCreateOption = Boolean(trimmedFilter) && filteredDisciplines.length === 0;

    const handleCreate = async () => {
        if (!trimmedFilter || creating) return;
        setCreating(true);
        try {
            const res = await fetch(`${apiBase}/api/disciplines`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: trimmedFilter })
            });
            const data = await parseJsonSafe(res);
            if (!res.ok || !data?.discipline?._id) {
                throw new Error(data?.error || "Failed to create discipline");
            }
            if (typeof onDisciplineCreated === "function") {
                onDisciplineCreated(data.discipline);
            }
            onChange?.(String(data.discipline._id));
            setFilterText("");
            setOpen(false);
            message.success(
                isBg
                    ? `Създадена нова дисциплина: "${data.discipline.name}"`
                    : `Created new discipline: "${data.discipline.name}"`
            );
        } catch (err) {
            message.error(
                err?.message ||
                (isBg
                    ? "Неуспешно създаване на дисциплина."
                    : "Could not create discipline.")
            );
        } finally {
            setCreating(false);
        }
    };

    const displayedValue = open ? filterText : selectedDiscipline?.name || "";

    return (
        <div
            style={{ position: "relative" }}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                    setOpen(false);
                    setFilterText("");
                }
            }}
        >
            <Input
                allowClear
                className="collab-navy-input"
                value={displayedValue}
                placeholder={
                    isBg
                        ? "Търси или създай дисциплина (по избор)"
                        : "Search or create discipline (optional)"
                }
                onFocus={() => {
                    setOpen(true);
                    setFilterText(selectedDiscipline?.name || "");
                }}
                onChange={(e) => {
                    const next = e.target.value;
                    setOpen(true);
                    setFilterText(next);
                    if (!next.trim()) {
                        onChange?.(undefined);
                    } else if (
                        selectedDiscipline &&
                        next.trim().toLowerCase() !==
                        selectedDiscipline.name.trim().toLowerCase()
                    ) {
                        onChange?.(undefined);
                    }
                }}
                onClear={() => {
                    setFilterText("");
                    onChange?.(undefined);
                }}
            />

            {open && (
                <div
                    className="collab-navy-combobox-dropdown"
                    style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        zIndex: 1050,
                        marginTop: 4,
                        maxHeight: 220,
                        overflowY: "auto",
                        borderRadius: 6
                    }}
                >
                    {filteredDisciplines.map((disc) => {
                        const isSelected = String(disc._id) === String(value || "");
                        return (
                            <div
                                key={disc._id}
                                tabIndex={0}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    onChange?.(String(disc._id));
                                    setFilterText("");
                                    setOpen(false);
                                }}
                                className={
                                    isSelected
                                        ? "collab-navy-combobox-option is-selected"
                                        : "collab-navy-combobox-option"
                                }
                            >
                                {disc.name}
                            </div>
                        );
                    })}

                    {showCreateOption && (
                        <div
                            tabIndex={0}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                handleCreate();
                            }}
                            className="collab-navy-combobox-create"
                            style={{ cursor: creating ? "wait" : "pointer" }}
                        >
                            <PlusOutlined style={{ marginRight: 6 }} />
                            {creating
                                ? isBg
                                    ? `Създаване на "${trimmedFilter}"...`
                                    : `Creating "${trimmedFilter}"...`
                                : isBg
                                    ? `Създай нова дисциплина "${trimmedFilter}"`
                                    : `Create new discipline "${trimmedFilter}"`}
                        </div>
                    )}

                    {!trimmedFilter && filteredDisciplines.length === 0 && (
                        <div style={{ padding: "10px 12px" }}>
                            <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                                {isBg
                                    ? "Няма създадени дисциплини. Започнете да пишете, за да създадете нова, или оставете празно."
                                    : "No disciplines exist yet. Type to create one, or leave this optional field blank."}
                            </Text>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * Collaborative course editor page managing topics, questions, and governance
 * proposals using MongoDB `_id` identifiers and resolving user display names.
 *
 * @returns {JSX.Element}
 */
export default function CourseEditorPage() {
    const { id: courseId } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, displayName, loading: profileLoading } = useUserProfile();

    const [course, setCourse] = useState(null);
    const [disciplines, setDisciplines] = useState([]);
    const [permissions, setPermissions] = useState({
        isMember: false,
        canContribute: false
    });
    const [profileNames, setProfileNames] = useState({});
    const [loadingCourse, setLoadingCourse] = useState(true);
    const [errorMsg, setErrorMsg] = useState(null);
    const [copiedInvite, setCopiedInvite] = useState(false);

    const [lockModalMessage, setLockModalMessage] = useState(null);

    const [isEditCourseModalOpen, setIsEditCourseModalOpen] = useState(false);
    const [savingCourseInfo, setSavingCourseInfo] = useState(false);
    const [courseInfoForm] = Form.useForm();

    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);
    const [editingTopic, setEditingTopic] = useState(null);
    const [savingTopic, setSavingTopic] = useState(false);
    const [topicForm] = Form.useForm();

    const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
    const [questionModalMode, setQuestionModalMode] = useState("create");
    const [questionTargetTopicId, setQuestionTargetTopicId] = useState(null);
    const [editingQuestion, setEditingQuestion] = useState(null);
    const [savingQuestion, setSavingQuestion] = useState(false);
    const [questionForm] = Form.useForm();

    const [deleteProposalTarget, setDeleteProposalTarget] = useState(null);
    const [proposalReason, setProposalReason] = useState("");
    const [submittingProposal, setSubmittingProposal] = useState(false);

    const [cancellingProposalId, setCancellingProposalId] = useState(null);

    const [votingKey, setVotingKey] = useState(null);
    const [leavingCourse, setLeavingCourse] = useState(false);

    const isBgRef = useRef(isBg);
    const isQuestionModalOpenRef = useRef(isQuestionModalOpen);
    const isTopicModalOpenRef = useRef(isTopicModalOpen);
    const isEditCourseModalOpenRef = useRef(isEditCourseModalOpen);
    const deleteProposalTargetRef = useRef(deleteProposalTarget);

    useEffect(() => {
        isBgRef.current = isBg;
    }, [isBg]);

    useEffect(() => {
        isQuestionModalOpenRef.current = isQuestionModalOpen;
    }, [isQuestionModalOpen]);

    useEffect(() => {
        isTopicModalOpenRef.current = isTopicModalOpen;
    }, [isTopicModalOpen]);

    useEffect(() => {
        isEditCourseModalOpenRef.current = isEditCourseModalOpen;
    }, [isEditCourseModalOpen]);

    useEffect(() => {
        deleteProposalTargetRef.current = deleteProposalTarget;
    }, [deleteProposalTarget]);

    const openLockModal = useCallback((kind) => {
        const bg = isBgRef.current;
        if (kind === "topic") {
            setLockModalMessage(
                bg
                    ? "Тази тема е заключена, докато приключи отвореното предложение за гласуване. Редакцията и изтриването са временно спрени дори за автора."
                    : "This topic is locked while an open governance proposal targets it. Edits and deletions are paused even for the author."
            );
            return;
        }
        setLockModalMessage(
            bg
                ? "Този въпрос е заключен, докато приключи отвореното предложение за гласуване. Редакцията и изтриването са временно спрени дори за автора."
                : "This question is locked while an open governance proposal targets it. Edits and deletions are paused even for the author."
        );
    }, []);

    const fetchDisciplines = useCallback(async (signal) => {
        try {
            const res = await fetch(`${API_BASE}/api/disciplines`, { signal });
            if (!res.ok) return;
            const data = await parseJsonSafe(res);
            if (!signal?.aborted) {
                setDisciplines(Array.isArray(data.disciplines) ? data.disciplines : []);
            }
        } catch (err) {
            if (err?.name === "AbortError") return;
        }
    }, []);

    const resolveContributorNames = useCallback(async (courseData, signal) => {
        if (!courseData) return;
        const ids = new Set();

        for (const m of courseData.members || []) {
            if (m?.userId) ids.add(String(m.userId));
        }

        for (const t of courseData.topics || []) {
            if (t?.createdBy) ids.add(String(t.createdBy));
            for (const q of t?.questions || []) {
                if (q?.createdBy) ids.add(String(q.createdBy));
            }
        }

        for (const p of courseData.proposals || []) {
            if (p?.proposedBy) ids.add(String(p.proposedBy));
            if (p?.targetUserId) ids.add(String(p.targetUserId));
            for (const v of p?.votes || []) {
                if (v?.userId) ids.add(String(v.userId));
            }
        }

        if (ids.size === 0) return;

        try {
            const url = new URL(`${API_BASE}/api/profiles`);
            url.searchParams.set("userIds", Array.from(ids).join(","));
            const res = await fetch(url.toString(), { signal });
            if (!res.ok) return;

            const data = await parseJsonSafe(res);
            const map = {};
            if (Array.isArray(data.profiles)) {
                for (const p of data.profiles) {
                    const profileId = p?._id != null ? String(p._id) : "";
                    if (profileId && p?.displayName) {
                        map[profileId] = p.displayName;
                    }
                }
            } else if (data?.names && typeof data.names === "object") {
                Object.assign(map, data.names);
            }

            if (!signal?.aborted && Object.keys(map).length > 0) {
                setProfileNames((prev) => ({ ...prev, ...map }));
            }
        } catch {
            // Optional endpoint; fallback to profile _id
        }
    }, []);

    const fetchCourseDetails = useCallback(
        async (signal) => {
            if (!courseId) return;
            setLoadingCourse(true);
            setErrorMsg(null);

            try {
                const url = new URL(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}`
                );
                if (userId) {
                    url.searchParams.set("userId", userId);
                }

                const res = await fetch(url.toString(), { signal });
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || `Failed to load course (${res.status})`);
                }

                if (!signal?.aborted) {
                    setCourse(data.course);
                    setPermissions(
                        data.permissions || {
                            isMember: false,
                            canContribute: false
                        }
                    );
                    resolveContributorNames(data.course, signal);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setErrorMsg(
                        err.message ||
                        (isBgRef.current
                            ? "Неуспешно зареждане на курса."
                            : "Could not load course.")
                    );
                }
            } finally {
                if (!signal?.aborted) {
                    setLoadingCourse(false);
                }
            }
        },
        [courseId, userId, resolveContributorNames]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        fetchDisciplines(controller.signal);
        fetchCourseDetails(controller.signal);
        return () => controller.abort();
    }, [profileLoading, fetchDisciplines, fetchCourseDetails]);

    const disciplineById = useMemo(() => {
        const map = new Map();
        for (const d of disciplines) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [disciplines]);

    useEffect(() => {
        if (!courseId) return;

        const subscribeToCourse = () => {
            socket.emit("course:subscribe", { courseId });
        };

        subscribeToCourse();
        socket.on("connect", subscribeToCourse);

        const handleCourseUpdated = (payload = {}) => {
            const incoming = payload.course;
            const updatedId = incoming?._id ? String(incoming._id) : String(payload.courseId || "");
            if (!incoming || updatedId !== String(courseId)) {
                return;
            }

            const bg = isBgRef.current;
            const isSelfUpdate = Boolean(
                payload.actorUserId && userId && payload.actorUserId === userId
            );
            const hasOpenModal =
                isQuestionModalOpenRef.current ||
                isTopicModalOpenRef.current ||
                isEditCourseModalOpenRef.current ||
                Boolean(deleteProposalTargetRef.current);

            const stillMember = Boolean(
                userId &&
                Array.isArray(incoming.members) &&
                incoming.members.some((m) => m?.userId === userId)
            );

            setPermissions((prev) => ({
                ...prev,
                isMember: stillMember,
                canContribute: stillMember
            }));

            if (payload.reason === "proposals_settled" && !hasOpenModal) {
                message.info(
                    bg
                        ? "Изтеклите предложения бяха автоматично приключени."
                        : "Expired proposals were automatically settled."
                );
            } else if (isSelfUpdate) {
                if (payload.reason === "proposal_created") {
                    message.success(
                        bg
                            ? "Предложението беше изпратено за гласуване."
                            : "You have submitted a proposal."
                    );
                } else if (payload.reason === "proposal_voted") {
                    message.success(
                        bg
                            ? "Вашият глас беше отчетен."
                            : "Your vote has been recorded."
                    );
                } else if (payload.reason !== "proposal_cancelled") {
                    message.success(
                        bg
                            ? "Вие обновихте курса."
                            : "You have updated the course."
                    );
                }
            } else if (hasOpenModal) {
                message.info(
                    bg
                        ? "Курсът беше обновен от друг участник. Затворете прозореца за новите данни."
                        : "Course updated by a co-owner. Close your open modal to see latest changes."
                );
            }

            if (hasOpenModal) {
                return;
            }

            setCourse((prev) => {
                if (!prev) return incoming;
                return {
                    ...incoming,
                    inviteCode: incoming.inviteCode || prev.inviteCode || ""
                };
            });
            resolveContributorNames(incoming);
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", subscribeToCourse);
            socket.off("course:updated", handleCourseUpdated);
            socket.emit("course:unsubscribe", { courseId });
        };
    }, [courseId, userId, resolveContributorNames]);

    const applyCoursePayload = useCallback(
        (nextCourse) => {
            if (!nextCourse) return;
            setCourse((prev) => ({
                ...nextCourse,
                inviteCode: nextCourse.inviteCode || prev?.inviteCode || ""
            }));
            resolveContributorNames(nextCourse);
        },
        [resolveContributorNames]
    );

    const getUserLabel = useCallback(
        (targetId) => {
            if (!targetId) return isBg ? "Неизвестен" : "Unknown";
            const normalizedTarget = String(targetId);
            if (userId && normalizedTarget === String(userId)) {
                return displayName
                    ? isBg
                        ? `${displayName} (Вие)`
                        : `${displayName} (You)`
                    : isBg
                        ? "Вие"
                        : "You";
            }
            return profileNames[normalizedTarget] || normalizedTarget;
        },
        [userId, displayName, profileNames, isBg]
    );

    const isMember = Boolean(permissions?.isMember);
    const memberCount = Array.isArray(course?.members)
        ? course.members.length
        : 1;

    const incomingOpenProposals = useMemo(
        () =>
            Array.isArray(course?.proposals)
                ? course.proposals.filter(
                    (p) => p?.status === "open" && p?.proposedBy !== userId
                )
                : [],
        [course, userId]
    );

    const myOpenProposals = useMemo(
        () =>
            Array.isArray(course?.proposals)
                ? course.proposals.filter(
                    (p) => p?.status === "open" && p?.proposedBy === userId
                )
                : [],
        [course, userId]
    );

    const totalOpenCount = incomingOpenProposals.length + myOpenProposals.length;

    const openProposals = useMemo(
        () => [...myOpenProposals, ...incomingOpenProposals],
        [myOpenProposals, incomingOpenProposals]
    );

    const lockedTopicIds = useMemo(() => {
        if (memberCount <= 1) return new Set();
        const ids = new Set();
        for (const p of openProposals) {
            if (p?.type === "delete_topic" && p?.topicId) {
                ids.add(String(p.topicId).trim());
            }
        }
        return ids;
    }, [memberCount, openProposals]);

    const lockedQuestionIds = useMemo(() => {
        if (memberCount <= 1) return new Set();
        const ids = new Set();
        for (const p of openProposals) {
            if (
                (p?.type === "edit_question" || p?.type === "delete_question") &&
                p?.questionId
            ) {
                ids.add(String(p.questionId).trim());
            }
        }
        return ids;
    }, [memberCount, openProposals]);

    const handleCopyInviteLink = async () => {
        if (!course?.inviteCode) return;
        const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(course.inviteCode)}`;
        try {
            await navigator.clipboard.writeText(inviteUrl);
            setCopiedInvite(true);
            message.success(
                isBg
                    ? "Връзката за покана е копирана!"
                    : "Invite link copied!"
            );
            setTimeout(() => setCopiedInvite(false), 2000);
        } catch {
            message.error(
                isBg ? "Неуспешно копиране." : "Failed to copy invite link."
            );
        }
    };

    const handleLeaveCourse = async () => {
        if (!courseId || !userId) return;
        setLeavingCourse(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to leave course");

            message.success(
                data.deleted
                    ? isBg
                        ? "Напуснахте и изтрихте курса (няма други съсобственици)."
                        : "Left and deleted course (no co-owners remained)."
                    : isBg
                        ? "Напуснахте съвместния курс."
                        : "Left collaborative course."
            );
            navigate("/profile/courses");
        } catch (err) {
            message.error(err.message || "Failed to leave course");
        } finally {
            setLeavingCourse(false);
        }
    };

    const openEditCourseModal = () => {
        courseInfoForm.resetFields();
        courseInfoForm.setFieldsValue({
            title: course?.title || "",
            disciplineId: getDisciplineId(course?.disciplineId)
        });
        setIsEditCourseModalOpen(true);
    };

    const handleSaveCourseInfo = async () => {
        try {
            const values = await courseInfoForm.validateFields();
            if (!courseId || !userId) return;

            setSavingCourseInfo(true);
            const title = values.title.trim();
            const disciplineId = values.disciplineId || null;

            if (memberCount <= 1) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            title,
                            disciplineId
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to update course");

                applyCoursePayload(data.course || data);
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_course",
                            title,
                            disciplineId
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || "Failed to propose course update");
                }

                if (data.course) {
                    applyCoursePayload(data.course);
                }
            }

            setIsEditCourseModalOpen(false);
            courseInfoForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save course info");
        } finally {
            setSavingCourseInfo(false);
        }
    };

    const openCreateTopicModal = () => {
        setEditingTopic(null);
        topicForm.resetFields();
        topicForm.setFieldsValue({ title: "" });
        setIsTopicModalOpen(true);
    };

    const openRenameTopicModal = (topic) => {
        if (topic?._id && lockedTopicIds.has(String(topic._id).trim())) {
            openLockModal("topic");
            return;
        }
        setEditingTopic(topic);
        topicForm.resetFields();
        topicForm.setFieldsValue({ title: topic.title });
        setIsTopicModalOpen(true);
    };

    const handleSaveTopic = async () => {
        try {
            const values = await topicForm.validateFields();
            if (!userId || !courseId) return;

            setSavingTopic(true);
            const title = values.title.trim();

            if (editingTopic) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics/${encodeURIComponent(editingTopic._id)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to rename topic");

                applyCoursePayload(data.course);
                setIsTopicModalOpen(false);
                setEditingTopic(null);
                topicForm.resetFields();
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title, questions: [] })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to create topic");

                applyCoursePayload(data.course);
                setIsTopicModalOpen(false);
                setEditingTopic(null);
                topicForm.resetFields();
            }
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save topic");
        } finally {
            setSavingTopic(false);
        }
    };

    const handleDirectDeleteOwnTopic = async (topic) => {
        if (!courseId || !userId || !topic?._id) return;
        if (lockedTopicIds.has(String(topic._id).trim())) {
            openLockModal("topic");
            return;
        }
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics/${encodeURIComponent(topic._id)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to delete topic");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to delete topic");
        }
    };

    const openCreateQuestionModal = (topicId) => {
        setQuestionModalMode("create");
        setQuestionTargetTopicId(topicId);
        setEditingQuestion(null);
        questionForm.resetFields();
        questionForm.setFieldsValue(createEmptyQuestionFormValues());
        setIsQuestionModalOpen(true);
    };

    const openEditOrProposeQuestionModal = (topicId, question) => {
        const normalizedTopicId = topicId != null ? String(topicId).trim() : "";
        const normalizedQuestionId = question?._id != null ? String(question._id).trim() : "";
        if (normalizedTopicId && lockedTopicIds.has(normalizedTopicId)) {
            openLockModal("topic");
            return;
        }
        if (normalizedQuestionId && lockedQuestionIds.has(normalizedQuestionId)) {
            openLockModal("question");
            return;
        }

        const ownerId = question?.createdBy != null ? String(question.createdBy).trim() : "";
        const currentUserId = userId != null ? String(userId).trim() : "";
        const isOwnQuestion = Boolean(ownerId && currentUserId && ownerId === currentUserId);

        setQuestionModalMode(isOwnQuestion ? "edit" : "propose");
        setQuestionTargetTopicId(topicId);
        setEditingQuestion(question);
        questionForm.resetFields();
        questionForm.setFieldsValue({
            ...questionToFormValues(question),
            reason: ""
        });
        setIsQuestionModalOpen(true);
    };

    const handleSaveQuestion = async () => {
        try {
            const values = await questionForm.validateFields();
            if (!userId || !courseId || !questionTargetTopicId) return;

            const correctIndex = Number(values.correctIndex ?? 0);
            const formattedOptions = (values.options || []).map((opt, idx) => ({
                ...(opt?._id ? { _id: opt._id } : {}),
                text: (opt?.text || "").trim(),
                isCorrect: idx === correctIndex,
                explanation: (opt?.explanation || "").trim()
            }));

            const questionPayload = {
                ...(editingQuestion?._id ? { _id: editingQuestion._id } : {}),
                question: values.question.trim(),
                options: formattedOptions
            };

            setSavingQuestion(true);

            if (questionModalMode === "create") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics/${encodeURIComponent(questionTargetTopicId)}/questions`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            question: questionPayload
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to add question");

                applyCoursePayload(data.course);
            } else if (questionModalMode === "edit") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics/${encodeURIComponent(questionTargetTopicId)}/questions/${encodeURIComponent(editingQuestion._id)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            question: questionPayload
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to update question");

                applyCoursePayload(data.course);
            } else if (questionModalMode === "propose") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_question",
                            topicId: questionTargetTopicId,
                            questionId: editingQuestion._id,
                            proposedQuestion: questionPayload,
                            reason: (values.reason || "").trim()
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || "Failed to submit edit proposal");
                }

                applyCoursePayload(data.course);
            }

            setIsQuestionModalOpen(false);
            setEditingQuestion(null);
            setQuestionTargetTopicId(null);
            questionForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save question");
        } finally {
            setSavingQuestion(false);
        }
    };

    const handleDirectDeleteOwnQuestion = async (topicId, questionId) => {
        if (!courseId || !userId || !topicId || !questionId) return;
        const normalizedTopicId = String(topicId).trim();
        const normalizedQuestionId = String(questionId).trim();
        if (lockedTopicIds.has(normalizedTopicId)) {
            openLockModal("topic");
            return;
        }
        if (lockedQuestionIds.has(normalizedQuestionId)) {
            openLockModal("question");
            return;
        }

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/topics/${encodeURIComponent(topicId)}/questions/${encodeURIComponent(questionId)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to delete question");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to delete question");
        }
    };

    const handleSubmitDeleteProposal = async () => {
        if (!deleteProposalTarget || !courseId || !userId) return;

        setSubmittingProposal(true);
        try {
            const isQuestion = deleteProposalTarget.kind === "question";
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        type: isQuestion ? "delete_question" : "delete_topic",
                        topicId: deleteProposalTarget.topicId,
                        ...(isQuestion
                            ? { questionId: deleteProposalTarget.questionId }
                            : {}),
                        reason: proposalReason.trim()
                    })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) {
                throw new Error(data.error || "Failed to submit deletion proposal");
            }

            applyCoursePayload(data.course);
            setDeleteProposalTarget(null);
            setProposalReason("");
        } catch (err) {
            message.error(err.message || "Failed to submit deletion proposal");
        } finally {
            setSubmittingProposal(false);
        }
    };

    const handleCancelOwnProposal = async (proposalId) => {
        if (!proposalId || !courseId || !userId) return;

        setCancellingProposalId(proposalId);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals/${encodeURIComponent(proposalId)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) {
                throw new Error(
                    data.error ||
                    (isBg
                        ? "Неуспешно отменяне на предложението."
                        : "Failed to cancel proposal.")
                );
            }

            if (data.course) {
                applyCoursePayload(data.course);
            } else {
                setCourse((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        proposals: (prev.proposals || []).filter(
                            (p) => p._id !== proposalId
                        )
                    };
                });
            }

            message.success(
                isBg
                    ? "Предложението беше отменено."
                    : "Proposal cancelled."
            );
        } catch (err) {
            message.error(
                err.message ||
                (isBg
                    ? "Грешка при отменяне на предложението."
                    : "Could not cancel proposal.")
            );
        } finally {
            setCancellingProposalId(null);
        }
    };

    const handleVoteProposal = async (proposalId, choice) => {
        if (!courseId || !userId || !proposalId) return;
        const key = `${proposalId}:${choice}`;
        setVotingKey(key);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals/${encodeURIComponent(proposalId)}/vote`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, choice })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to record vote");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to submit vote");
        } finally {
            setVotingKey(null);
        }
    };

    if (profileLoading || loadingCourse) {
        return (
            <div className="collab-page-shell" style={{ padding: 56, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    if (errorMsg || !course) {
        return (
            <div className="collab-page-shell">
                <div style={{ maxWidth: 820, margin: "0 auto" }}>
                    <Button
                        type="text"
                        className="collab-navy-ghost-btn"
                        icon={<ArrowLeftOutlined />}
                        onClick={() => navigate("/profile/courses")}
                        style={{ marginBottom: 16, paddingInline: 8 }}
                    >
                        {isBg
                            ? "Обратно към моите курсове"
                            : "Back to My Courses"}
                    </Button>
                    <Alert
                        type="error"
                        showIcon
                        message={isBg ? "Грешка" : "Unable to Load Course"}
                        description={errorMsg || "Course not found."}
                    />
                </div>
            </div>
        );
    }

    const topics = Array.isArray(course.topics) ? course.topics : [];

    return (
        <div
            className="collab-page-shell"
            style={{ overflowX: "clip" }}
        >
            <div style={{ maxWidth: 980, width: "100%", margin: "0 auto" }}>
                <CourseTopBar
                    isBg={isBg}
                    isMember={isMember}
                    inviteCode={course.inviteCode}
                    copiedInvite={copiedInvite}
                    memberCount={memberCount}
                    leavingCourse={leavingCourse}
                    onBack={() => navigate("/profile/courses")}
                    onCopyInviteLink={handleCopyInviteLink}
                    onLeaveCourse={handleLeaveCourse}
                />

                <CourseHeaderCard
                    course={course}
                    isMember={isMember}
                    isBg={isBg}
                    memberCount={memberCount}
                    getUserLabel={getUserLabel}
                    onOpenCreateTopic={openCreateTopicModal}
                    onOpenEditCourse={openEditCourseModal}
                />

                {isMember && totalOpenCount > 0 && (
                    <ProposalsSection
                        topics={topics}
                        myOpenProposals={myOpenProposals}
                        incomingOpenProposals={incomingOpenProposals}
                        userId={userId}
                        isBg={isBg}
                        votingKey={votingKey}
                        cancellingProposalId={cancellingProposalId}
                        getUserLabel={getUserLabel}
                        onCancelProposal={handleCancelOwnProposal}
                        onVoteProposal={handleVoteProposal}
                        onProposalExpired={fetchCourseDetails}
                        disciplineById={disciplineById}
                    />
                )}

                <TopicsSection
                    courseCreatedBy={course.createdBy}
                    courseId={courseId}
                    topics={topics}
                    userId={userId}
                    isMember={isMember}
                    isBg={isBg}
                    lockedTopicIds={lockedTopicIds}
                    lockedQuestionIds={lockedQuestionIds}
                    onLockedClick={openLockModal}
                    getUserLabel={getUserLabel}
                    onOpenCreateTopic={openCreateTopicModal}
                    onOpenRenameTopic={openRenameTopicModal}
                    onDeleteOwnTopic={handleDirectDeleteOwnTopic}
                    onOpenDeleteTopicProposal={(topic) => {
                        setProposalReason("");
                        setDeleteProposalTarget({
                            kind: "topic",
                            topicId: topic._id,
                            label: topic.title
                        });
                    }}
                    onOpenCreateQuestion={openCreateQuestionModal}
                    onOpenEditOrProposeQuestion={openEditOrProposeQuestionModal}
                    onDeleteOwnQuestion={handleDirectDeleteOwnQuestion}
                    onOpenDeleteQuestionProposal={(topicId, q) => {
                        setProposalReason("");
                        setDeleteProposalTarget({
                            kind: "question",
                            topicId,
                            questionId: q._id,
                            label: q.question
                        });
                    }}
                />

                <Modal
                    className="collab-navy-modal"
                    open={Boolean(lockModalMessage)}
                    centered
                    style={{ maxWidth: "calc(100vw - 24px)" }}
                    title={
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#ffffff" }}>
                            <LockOutlined />
                            {isBg ? "Заключено от гласуване" : "Locked by Governance Vote"}
                        </span>
                    }
                    cancelButtonProps={{ style: { display: "none" } }}
                    okText={isBg ? "Разбрах" : "OK"}
                    onOk={() => setLockModalMessage(null)}
                    onCancel={() => setLockModalMessage(null)}
                >
                    <Text style={{ color: "#ffffff" }}>{lockModalMessage}</Text>
                </Modal>

                <Modal
                    className="collab-navy-modal"
                    open={isEditCourseModalOpen}
                    style={{ maxWidth: "calc(100vw - 24px)" }}
                    title={
                        memberCount <= 1
                            ? isBg
                                ? "Редактиране на курса"
                                : "Edit Course Info"
                            : isBg
                                ? "Предложи промяна на курса (Гласуване)"
                                : "Propose Course Update (Majority Vote)"
                    }
                    okText={
                        memberCount <= 1
                            ? isBg
                                ? "Запази"
                                : "Save"
                            : isBg
                                ? "Пусни за гласуване"
                                : "Propose Update"
                    }
                    cancelText={isBg ? "Отказ" : "Cancel"}
                    cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
                    confirmLoading={savingCourseInfo}
                    onOk={handleSaveCourseInfo}
                    onCancel={() => {
                        setIsEditCourseModalOpen(false);
                        courseInfoForm.resetFields();
                    }}
                    destroyOnHidden
                >
                    <Form
                        form={courseInfoForm}
                        layout="vertical"
                        style={{ marginTop: 12 }}
                    >
                        {memberCount > 1 && (
                            <Alert
                                type="info"
                                showIcon
                                style={{ marginBottom: 14 }}
                                message={
                                    isBg
                                        ? "Курсът има няколко съсобственици. Промяната на заглавието или дисциплината изисква одобрение с мнозинство."
                                        : "This course has multiple co-owners. Changing the title or discipline requires a majority vote."
                                }
                            />
                        )}

                        <Form.Item
                            name="title"
                            label={
                                <span style={{ color: "#ffffff" }}>
                                    {isBg ? "Заглавие на курса" : "Course Title"}
                                </span>
                            }
                            rules={[
                                {
                                    required: true,
                                    message: isBg
                                        ? "Въведете заглавие"
                                        : "Please enter a course title"
                                }
                            ]}
                        >
                            <Input
                                className="collab-navy-input"
                                placeholder={
                                    isBg
                                        ? "напр. Основи на уеб разработката"
                                        : "e.g., Web Development Fundamentals"
                                }
                            />
                        </Form.Item>

                        <Form.Item
                            name="disciplineId"
                            label={
                                <span style={{ color: "#ffffff" }}>
                                    {isBg ? "Дисциплина (по избор)" : "Discipline (optional)"}
                                </span>
                            }
                        >
                            <DisciplineEditorCombobox
                                apiBase={API_BASE}
                                disciplines={disciplines}
                                onDisciplineCreated={(createdDisc) => {
                                    setDisciplines((prev) =>
                                        prev.some(
                                            (d) =>
                                                String(d._id) ===
                                                String(createdDisc._id)
                                        )
                                            ? prev
                                            : [...prev, createdDisc]
                                    );
                                }}
                                isBg={isBg}
                            />
                        </Form.Item>
                    </Form>
                </Modal>

                <TopicModal
                    open={isTopicModalOpen}
                    editingTopic={editingTopic}
                    isBg={isBg}
                    saving={savingTopic}
                    form={topicForm}
                    onOk={handleSaveTopic}
                    onCancel={() => {
                        setIsTopicModalOpen(false);
                        setEditingTopic(null);
                        topicForm.resetFields();
                    }}
                />

                <QuestionModal
                    open={isQuestionModalOpen}
                    mode={questionModalMode}
                    isBg={isBg}
                    saving={savingQuestion}
                    form={questionForm}
                    initialValues={createEmptyQuestionFormValues()}
                    onOk={handleSaveQuestion}
                    onCancel={() => {
                        setIsQuestionModalOpen(false);
                        setEditingQuestion(null);
                        setQuestionTargetTopicId(null);
                        questionForm.resetFields();
                    }}
                />

                <DeleteProposalModal
                    target={deleteProposalTarget}
                    reason={proposalReason}
                    isBg={isBg}
                    submitting={submittingProposal}
                    onChangeReason={setProposalReason}
                    onOk={handleSubmitDeleteProposal}
                    onCancel={() => {
                        setDeleteProposalTarget(null);
                        setProposalReason("");
                    }}
                />
            </div>
        </div>
    );
}