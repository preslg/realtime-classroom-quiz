import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Result, Spin, message } from "antd";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";
import CourseHeaderCard from "../components/CourseEditor/CourseHeaderCard";
import ProposalsPanel from "../components/CourseEditor/ProposalsPanel";
import TopicsAccordion from "../components/CourseEditor/TopicsAccordion";
import TopicModal from "../components/CourseEditor/TopicModal";
import QuestionModal from "../components/CourseEditor/QuestionModal";
import DeleteProposalModal from "../components/CourseEditor/DeleteProposalModal";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const CONTENT_CHANGE_REASONS = new Set([
    "course_updated",
    "topic_created",
    "topic_updated",
    "topic_deleted",
    "questions_added",
    "member_joined",
    "member_left"
]);

function normalizeSlug(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function hasApprovedProposalChange(prevCourse, nextCourse) {
    if (!prevCourse || !nextCourse) return false;
    const prevMap = new Map(
        (prevCourse.proposals || []).map((p) => [p.id, p.status])
    );
    return (nextCourse.proposals || []).some(
        (p) => p.status === "approved" && prevMap.get(p.id) !== "approved"
    );
}

export default function CourseEditorPage() {
    const { slug } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const { profile } = useUserProfile();

    const isBg = lang === "bg";
    const normalizedSlug = normalizeSlug(slug);
    const userId = profile?.userId || "";

    const [course, setCourse] = useState(null);
    const [permissions, setPermissions] = useState({
        isMember: false,
        canContribute: false
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [activeTopicKeys, setActiveTopicKeys] = useState([]);
    const [contributorNames, setContributorNames] = useState({});

    // Modal state
    const [topicModal, setTopicModal] = useState({
        open: false,
        mode: "create",
        topicId: "",
        initialTitle: ""
    });
    const [questionModal, setQuestionModal] = useState({
        open: false,
        mode: "create",
        defaultTopicId: "",
        initialQuestion: null
    });
    const [deleteProposalTarget, setDeleteProposalTarget] = useState(null);

    // Loading states for actions
    const [submittingTopic, setSubmittingTopic] = useState(false);
    const [submittingQuestion, setSubmittingQuestion] = useState(false);
    const [submittingDeleteProposal, setSubmittingDeleteProposal] = useState(false);
    const [votingKey, setVotingKey] = useState(null);
    const [cancellingProposalId, setCancellingProposalId] = useState(null);

    const courseRef = useRef(null);
    const contributorNamesRef = useRef({});
    const isTopicModalOpenRef = useRef(false);
    const isQuestionModalOpenRef = useRef(false);
    const deleteProposalTargetRef = useRef(null);

    useEffect(() => {
        courseRef.current = course;
    }, [course]);

    useEffect(() => {
        contributorNamesRef.current = contributorNames;
    }, [contributorNames]);

    useEffect(() => {
        isTopicModalOpenRef.current = topicModal.open;
    }, [topicModal.open]);

    useEffect(() => {
        isQuestionModalOpenRef.current = questionModal.open;
    }, [questionModal.open]);

    useEffect(() => {
        deleteProposalTargetRef.current = deleteProposalTarget;
    }, [deleteProposalTarget]);

    const resolveContributorNames = useCallback(async (courseObj) => {
        if (!courseObj) return;
        const ids = new Set();

        if (courseObj.createdBy) ids.add(courseObj.createdBy);
        for (const m of courseObj.members || []) {
            if (m?.userId) ids.add(m.userId);
        }
        for (const p of courseObj.proposals || []) {
            if (p?.proposedBy) ids.add(p.proposedBy);
            if (p?.targetUserId) ids.add(p.targetUserId);
            for (const v of p?.votes || []) {
                if (v?.userId) ids.add(v.userId);
            }
        }
        for (const t of courseObj.topics || []) {
            if (t?.createdBy) ids.add(t.createdBy);
            for (const q of t?.questions || []) {
                if (q?.createdBy) ids.add(q.createdBy);
            }
        }

        const existingNames = contributorNamesRef.current;
        const missingIds = [...ids].filter((id) => !existingNames[id]);
        if (missingIds.length === 0) return;

        try {
            const res = await fetch(
                `${API_BASE}/api/profiles/lookup?ids=${encodeURIComponent(missingIds.join(","))}`
            );
            if (!res.ok) return;
            const data = await res.json();
            if (data?.profiles && typeof data.profiles === "object") {
                setContributorNames((prev) => {
                    const next = { ...prev };
                    for (const [id, info] of Object.entries(data.profiles)) {
                        next[id] =
                            info?.displayName || info?.name || info?.username || id;
                    }
                    return next;
                });
            }
        } catch {
            // Non-blocking fallback to raw userId
        }
    }, []);

    const resolveName = useCallback(
        (id) => {
            if (!id) return "";
            if (id === userId && profile?.displayName) return profile.displayName;
            return contributorNames[id] || id;
        },
        [userId, profile?.displayName, contributorNames]
    );

    const fetchCourseDetails = useCallback(async () => {
        if (!normalizedSlug) return;
        setLoading(true);
        setError(null);

        try {
            const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}${query}`
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(
                    data?.error || (isBg ? "Грешка при зареждане на курса" : "Failed to load course")
                );
            }

            setCourse(data.course);
            setPermissions(
                data.permissions || {
                    isMember: false,
                    canContribute: false
                }
            );
            if (Array.isArray(data.course?.topics) && data.course.topics.length > 0) {
                setActiveTopicKeys((prev) =>
                    prev.length > 0 ? prev : [data.course.topics[0].id]
                );
            }
            resolveContributorNames(data.course);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [normalizedSlug, userId, isBg, resolveContributorNames]);

    useEffect(() => {
        fetchCourseDetails();
    }, [fetchCourseDetails]);

    const handleCourseUpdated = useCallback(
        (payload = {}) => {
            if (normalizeSlug(payload.slug) !== normalizedSlug || !payload.course) {
                return;
            }

            const incoming = payload.course;
            const isSelfUpdate = Boolean(
                payload.actorUserId && userId && payload.actorUserId === userId
            );
            const hasOpenModal =
                isTopicModalOpenRef.current ||
                isQuestionModalOpenRef.current ||
                Boolean(deleteProposalTargetRef.current);

            const contentChanged =
                CONTENT_CHANGE_REASONS.has(payload.reason) ||
                hasApprovedProposalChange(courseRef.current, incoming);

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

            if (contentChanged) {
                if (hasOpenModal && !isSelfUpdate) {
                    message.info(
                        isBg
                            ? "Съдържанието на курса беше обновено от друг участник. Затворете прозореца за новите данни."
                            : "Course content was updated by a co-owner. Close your open modal to see latest changes."
                    );
                } else {
                    message.success(
                        isBg ? "Курсът беше обновен." : "Course updated."
                    );
                }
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
        },
        [normalizedSlug, userId, isBg, resolveContributorNames]
    );

    useEffect(() => {
        if (!normalizedSlug) return;

        const joinCourseRoom = () => {
            socket.emit("course:join", { slug: normalizedSlug, userId });
        };

        joinCourseRoom();
        socket.on("connect", joinCourseRoom);
        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", joinCourseRoom);
            socket.off("course:updated", handleCourseUpdated);
        };
    }, [normalizedSlug, userId, handleCourseUpdated]);

    const applyCourseResponse = useCallback(
        (updatedCourse) => {
            if (!updatedCourse) return;
            setCourse((prev) => ({
                ...updatedCourse,
                inviteCode: updatedCourse.inviteCode || prev?.inviteCode || ""
            }));
            resolveContributorNames(updatedCourse);
        },
        [resolveContributorNames]
    );

    // Topic create / rename
    const handleTopicSubmit = async (title) => {
        if (!userId || !normalizedSlug) return;
        setSubmittingTopic(true);
        try {
            if (topicModal.mode === "rename" && topicModal.topicId) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics/${encodeURIComponent(topicModal.topicId)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data?.error || "Failed to rename topic");
                applyCourseResponse(data.course);
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data?.error || "Failed to create topic");
                applyCourseResponse(data.course);
                if (data.topic?.id) {
                    setActiveTopicKeys((prev) => [...new Set([...prev, data.topic.id])]);
                }
            }
            setTopicModal({ open: false, mode: "create", topicId: "", initialTitle: "" });
        } catch (err) {
            message.error(err.message);
        } finally {
            setSubmittingTopic(false);
        }
    };

    // Topic delete (direct if owner, proposal if co-owner)
    const handleRequestDeleteTopic = async (topic, isOwner) => {
        if (!userId || !normalizedSlug) return;

        if (!isOwner) {
            setDeleteProposalTarget({
                kind: "topic",
                topicId: topic.id,
                topicTitle: topic.title
            });
            return;
        }

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics/${encodeURIComponent(topic.id)}?userId=${encodeURIComponent(userId)}`,
                { method: "DELETE" }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "Failed to delete topic");
            applyCourseResponse(data.course);
        } catch (err) {
            message.error(err.message);
        }
    };

    // Question create / direct edit / propose edit
    const handleQuestionSubmit = async ({ topicId, questionId, question, options, reason }) => {
        if (!userId || !normalizedSlug || !topicId) return;
        setSubmittingQuestion(true);

        try {
            if (questionModal.mode === "propose_edit") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_question",
                            topicId,
                            questionId,
                            proposedQuestion: { id: questionId, question, options },
                            reason
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data?.error || "Failed to submit edit proposal");
                applyCourseResponse(data.course);
            } else if (questionModal.mode === "edit") {
                const targetTopic = (course?.topics || []).find((t) => t.id === topicId);
                const nextQuestions = (targetTopic?.questions || []).map((q) =>
                    q.id === questionId ? { ...q, question, options } : q
                );
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics/${encodeURIComponent(topicId)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, questions: nextQuestions })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data?.error || "Failed to update question");
                applyCourseResponse(data.course);
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics/${encodeURIComponent(topicId)}/questions`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            question: { question, options }
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data?.error || "Failed to add question");
                applyCourseResponse(data.course);
            }

            setQuestionModal({
                open: false,
                mode: "create",
                defaultTopicId: "",
                initialQuestion: null
            });
        } catch (err) {
            message.error(err.message);
        } finally {
            setSubmittingQuestion(false);
        }
    };

    // Question delete (direct if owner, proposal if co-owner)
    const handleDeleteOrProposeQuestion = async (topic, q, isOwner) => {
        if (!userId || !normalizedSlug) return;

        if (!isOwner) {
            setDeleteProposalTarget({
                kind: "question",
                topicId: topic.id,
                topicTitle: topic.title,
                questionId: q.id,
                questionText: q.question
            });
            return;
        }

        try {
            const remaining = (topic.questions || []).filter((item) => item.id !== q.id);
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/topics/${encodeURIComponent(topic.id)}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, questions: remaining })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "Failed to delete question");
            applyCourseResponse(data.course);
        } catch (err) {
            message.error(err.message);
        }
    };

    // Submit delete proposal (topic or question)
    const handleConfirmDeleteProposal = async (reason) => {
        if (!deleteProposalTarget || !userId || !normalizedSlug) return;
        setSubmittingDeleteProposal(true);

        try {
            const payload =
                deleteProposalTarget.kind === "topic"
                    ? {
                          userId,
                          type: "delete_topic",
                          topicId: deleteProposalTarget.topicId,
                          reason
                      }
                    : {
                          userId,
                          type: "delete_question",
                          topicId: deleteProposalTarget.topicId,
                          questionId: deleteProposalTarget.questionId,
                          reason
                      };

            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "Failed to submit delete proposal");
            applyCourseResponse(data.course);
            setDeleteProposalTarget(null);
        } catch (err) {
            message.error(err.message);
        } finally {
            setSubmittingDeleteProposal(false);
        }
    };

    const handleVoteProposal = async (proposalId, choice) => {
        if (!userId || !normalizedSlug || !proposalId) return;
        const key = `${proposalId}:${choice}`;
        setVotingKey(key);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/proposals/${encodeURIComponent(proposalId)}/vote`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, choice })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "Failed to record vote");
            applyCourseResponse(data.course);
        } catch (err) {
            message.error(err.message);
        } finally {
            setVotingKey(null);
        }
    };

    const handleCancelOwnProposal = async (proposalId) => {
        if (!userId || !normalizedSlug || !proposalId) return;
        setCancellingProposalId(proposalId);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(normalizedSlug)}/proposals/${encodeURIComponent(proposalId)}?userId=${encodeURIComponent(userId)}`,
                { method: "DELETE" }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || "Failed to cancel proposal");
            applyCourseResponse(data.course);
            message.success(
                isBg ? "Предложението беше отменено." : "Proposal cancelled."
            );
        } catch (err) {
            message.error(err.message);
        } finally {
            setCancellingProposalId(null);
        }
    };

    const canContribute = useMemo(
        () => Boolean(permissions.isMember || permissions.canContribute),
        [permissions]
    );

    if (loading) {
        return (
            <div style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    if (error || !course) {
        return (
            <div style={{ maxWidth: 600, margin: "32px auto", padding: 16 }}>
                <Result
                    status="error"
                    title={isBg ? "Курсът не може да бъде зареден" : "Unable to load course"}
                    subTitle={error}
                    extra={
                        <Button type="primary" onClick={() => navigate("/")}>
                            {isBg ? "Към курсовете" : "Back to Courses"}
                        </Button>
                    }
                />
            </div>
        );
    }

    return (
        <div style={{ maxWidth: 960, margin: "0 auto", padding: 16 }}>
            <CourseHeaderCard
                course={course}
                userId={userId}
                canContribute={canContribute}
                isBg={isBg}
                onBack={() => navigate("/")}
                onOpenNewTopic={() =>
                    setTopicModal({
                        open: true,
                        mode: "create",
                        topicId: "",
                        initialTitle: ""
                    })
                }
                resolveName={resolveName}
            />

            <ProposalsPanel
                course={course}
                userId={userId}
                isBg={isBg}
                votingKey={votingKey}
                cancellingProposalId={cancellingProposalId}
                onVote={handleVoteProposal}
                onCancel={handleCancelOwnProposal}
                resolveName={resolveName}
            />

            <TopicsAccordion
                topics={course.topics || []}
                userId={userId}
                canContribute={canContribute}
                isBg={isBg}
                activeTopicKeys={activeTopicKeys}
                onChangeActiveTopics={setActiveTopicKeys}
                onAddQuestionToTopic={(topicId) =>
                    setQuestionModal({
                        open: true,
                        mode: "create",
                        defaultTopicId: topicId,
                        initialQuestion: null
                    })
                }
                onRenameTopic={(topic) =>
                    setTopicModal({
                        open: true,
                        mode: "rename",
                        topicId: topic.id,
                        initialTitle: topic.title
                    })
                }
                onRequestDeleteTopic={handleRequestDeleteTopic}
                onEditOrProposeQuestion={(topic, q, isOwner) =>
                    setQuestionModal({
                        open: true,
                        mode: isOwner ? "edit" : "propose_edit",
                        defaultTopicId: topic.id,
                        initialQuestion: q
                    })
                }
                onDeleteOrProposeQuestion={handleDeleteOrProposeQuestion}
                resolveName={resolveName}
            />

            <TopicModal
                open={topicModal.open}
                mode={topicModal.mode}
                initialTitle={topicModal.initialTitle}
                isBg={isBg}
                submitting={submittingTopic}
                onCancel={() =>
                    setTopicModal({ open: false, mode: "create", topicId: "", initialTitle: "" })
                }
                onSubmit={handleTopicSubmit}
            />

            <QuestionModal
                open={questionModal.open}
                mode={questionModal.mode}
                topics={course.topics || []}
                defaultTopicId={questionModal.defaultTopicId}
                initialQuestion={questionModal.initialQuestion}
                isBg={isBg}
                submitting={submittingQuestion}
                onCancel={() =>
                    setQuestionModal({
                        open: false,
                        mode: "create",
                        defaultTopicId: "",
                        initialQuestion: null
                    })
                }
                onSubmit={handleQuestionSubmit}
            />

            <DeleteProposalModal
                target={deleteProposalTarget}
                isBg={isBg}
                submitting={submittingDeleteProposal}
                onCancel={() => setDeleteProposalTarget(null)}
                onConfirm={handleConfirmDeleteProposal}
            />
        </div>
    );
}