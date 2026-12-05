import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Col,
    Empty,
    Input,
    Modal,
    Row,
    Select,
    Space,
    Spin,
    Tag,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
    AuditOutlined,
    BookOutlined,
    CheckCircleOutlined,
    ClockCircleOutlined,
    EditOutlined,
    KeyOutlined,
    PlayCircleOutlined,
    SearchOutlined,
    TeamOutlined,
    UserAddOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const { Title, Text } = Typography;
const { TextArea } = Input;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeSlug(rawSlug) {
    return typeof rawSlug === "string" ? rawSlug.trim().toLowerCase() : "";
}

function getCourseSlug(course) {
    return course?.slug || course?.id;
}

function getCourseQuestionTotal(course) {
    if (!Array.isArray(course?.topics)) return 0;
    return course.topics.reduce((sum, topic) => {
        if (typeof topic?.questionCount === "number") return sum + topic.questionCount;
        if (Array.isArray(topic?.questions)) return sum + topic.questions.length;
        return sum;
    }, 0);
}

function extractInviteCode(rawInput) {
    const trimmed = String(rawInput || "").trim();
    if (!trimmed) return "";
    const match = trimmed.match(/\/join\/([A-Za-z0-9_-]+)/i);
    if (match?.[1]) {
        return match[1].toUpperCase();
    }
    return trimmed.toUpperCase();
}

export default function PublicCoursesPage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, loading: profileLoading } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [fetchError, setFetchError] = useState(null);

    const [searchQuery, setSearchQuery] = useState("");
    const [selectedSubject, setSelectedSubject] = useState(undefined);

    // Request to Join Modal (join_course proposal)
    const [joinRequestCourse, setJoinRequestCourse] = useState(null);
    const [joinReason, setJoinReason] = useState("");
    const [submittingJoinRequest, setSubmittingJoinRequest] = useState(false);

    // Direct Join via Invite Code Modal
    const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
    const [inviteInput, setInviteInput] = useState("");
    const [joiningWithCode, setJoiningWithCode] = useState(false);

    const fetchPublicCourses = useCallback(
        async (signal) => {
            setLoadingCourses(true);
            setFetchError(null);

            try {
                const url = new URL(`${API_BASE}/api/public-courses`);
                if (userId) {
                    url.searchParams.set("userId", userId);
                }

                const res = await fetch(url.toString(), { signal });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(
                        data.error || `Failed to load public courses (${res.status})`
                    );
                }

                if (!signal?.aborted) {
                    setCourses(Array.isArray(data.courses) ? data.courses : []);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setFetchError(
                        err.message ||
                        (isBg
                            ? "Неуспешно зареждане на публичните курсове."
                            : "Could not load public courses.")
                    );
                }
            } finally {
                if (!signal?.aborted) {
                    setLoadingCourses(false);
                }
            }
        },
        [userId, isBg]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        fetchPublicCourses(controller.signal);
        return () => controller.abort();
    }, [profileLoading, fetchPublicCourses]);

    const subscribedSlugsKey = useMemo(
        () =>
            courses
                .map((c) => normalizeSlug(getCourseSlug(c)))
                .filter(Boolean)
                .sort()
                .join(","),
        [courses]
    );

    // Real-time Socket.io sync when a join_course proposal is approved/rejected or topics change
    useEffect(() => {
        if (!subscribedSlugsKey) return;
        const slugs = subscribedSlugsKey.split(",");

        const subscribeAll = () => {
            for (const s of slugs) {
                socket.emit("course:subscribe", { slug: s });
            }
        };

        subscribeAll();
        socket.on("connect", subscribeAll);

        const handleCourseUpdated = (payload = {}) => {
            const updatedSlug = normalizeSlug(payload.slug);
            const incoming = payload.course;
            if (!updatedSlug || !incoming) return;

            setCourses((prev) =>
                prev.map((existing) => {
                    if (normalizeSlug(getCourseSlug(existing)) !== updatedSlug) {
                        return existing;
                    }

                    const members = Array.isArray(incoming.members)
                        ? incoming.members
                        : existing.members || [];
                    const isMember = Boolean(
                        userId && members.some((m) => m?.userId === userId)
                    );

                    const openJoinProposal =
                        userId && Array.isArray(incoming.proposals)
                            ? incoming.proposals.find(
                                (p) =>
                                    p?.type === "join_course" &&
                                    p?.targetUserId === userId &&
                                    p?.status === "open"
                            )
                            : null;

                    return {
                        ...existing,
                        title: incoming.title ?? existing.title,
                        subject: incoming.subject ?? existing.subject,
                        topics: Array.isArray(incoming.topics)
                            ? incoming.topics
                            : existing.topics,
                        members,
                        memberCount: members.length,
                        isMember,
                        hasPendingJoinRequest: isMember
                            ? false
                            : Boolean(openJoinProposal),
                        pendingJoinProposalId: isMember
                            ? null
                            : openJoinProposal?.id || null
                    };
                })
            );
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", subscribeAll);
            socket.off("course:updated", handleCourseUpdated);
            for (const s of slugs) {
                socket.emit("course:unsubscribe", { slug: s });
            }
        };
    }, [subscribedSlugsKey, userId]);

    const subjectOptions = useMemo(() => {
        const unique = new Set();
        for (const c of courses) {
            if (c?.subject && typeof c.subject === "string") {
                unique.add(c.subject.trim());
            }
        }
        return Array.from(unique)
            .sort((a, b) => a.localeCompare(b))
            .map((subj) => ({ label: subj, value: subj }));
    }, [courses]);

    const filteredCourses = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return courses.filter((c) => {
            if (
                selectedSubject &&
                String(c.subject || "").toLowerCase() !==
                selectedSubject.toLowerCase()
            ) {
                return false;
            }

            if (!q) return true;

            const titleMatch = c.title?.toLowerCase().includes(q);
            const subjectMatch = c.subject?.toLowerCase().includes(q);
            const topicMatch = Array.isArray(c.topics)
                ? c.topics.some((t) => t?.title?.toLowerCase().includes(q))
                : false;

            return Boolean(titleMatch || subjectMatch || topicMatch);
        });
    }, [courses, searchQuery, selectedSubject]);

    const handleSubmitJoinProposal = async () => {
        if (!joinRequestCourse || !userId) return;
        const slug = getCourseSlug(joinRequestCourse);
        if (!slug) return;

        setSubmittingJoinRequest(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        type: "join_course",
                        reason: joinReason.trim()
                    })
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(
                    data.error || "Failed to submit join request"
                );
            }

            setCourses((prev) =>
                prev.map((c) =>
                    getCourseSlug(c) === slug
                        ? {
                            ...c,
                            hasPendingJoinRequest: true,
                            pendingJoinProposalId: data.proposal?.id || null
                        }
                        : c
                )
            );

            message.success(
                isBg
                    ? "Заявката за присъединяване е изпратена за гласуване!"
                    : "Join request sent to course co-owners for majority vote!"
            );
            setJoinRequestCourse(null);
            setJoinReason("");
        } catch (err) {
            message.error(
                err.message ||
                (isBg
                    ? "Неуспешно изпращане на заявката."
                    : "Could not submit join request.")
            );
        } finally {
            setSubmittingJoinRequest(false);
        }
    };

    const handleDirectJoinByCode = async () => {
        const code = extractInviteCode(inviteInput);
        if (!code) {
            message.warning(
                isBg
                    ? "Въведете код или връзка за покана."
                    : "Please enter an invite code or link."
            );
            return;
        }
        if (!userId) return;

        setJoiningWithCode(true);
        try {
            const res = await fetch(`${API_BASE}/api/courses/join`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, inviteCode: code })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Invalid or expired invite code");
            }

            const joinedSlug = getCourseSlug(data.course);
            if (joinedSlug) {
                setCourses((prev) =>
                    prev.map((c) =>
                        getCourseSlug(c) === joinedSlug
                            ? {
                                ...c,
                                isMember: true,
                                hasPendingJoinRequest: false,
                                pendingJoinProposalId: null,
                                memberCount: Array.isArray(data.course?.members)
                                    ? data.course.members.length
                                    : (c.memberCount || 1) + 1
                            }
                            : c
                    )
                );
            }

            message.success(
                data.alreadyMember
                    ? isBg
                        ? "Вече сте съсобственик в този курс."
                        : "You are already a co-owner of this course."
                    : isBg
                        ? "Присъединихте се като съсобственик!"
                        : "Joined course as a co-owner!"
            );
            setIsInviteModalOpen(false);
            setInviteInput("");
        } catch (err) {
            message.error(
                err.message ||
                (isBg
                    ? "Невалиден код за покана."
                    : "Invalid or expired invite code.")
            );
        } finally {
            setJoiningWithCode(false);
        }
    };

    if (profileLoading) {
        return (
            <div style={{ padding: 56, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    return (
        <div
            style={{
                maxWidth: 1060,
                width: "100%",
                margin: "0 auto",
                padding: "24px 16px 56px"
            }}
        >
            {/* Top Navigation */}
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                    marginBottom: 16
                }}
            >
                <Space wrap>
                    <Button
                        type="text"
                        icon={<ArrowLeftOutlined />}
                        onClick={() => navigate("/")}
                        style={{ paddingInline: 0 }}
                    >
                        {isBg ? "Към тестовете" : "Back to Quiz Builder"}
                    </Button>
                </Space>

                <Space wrap>
                    <Button
                        icon={<KeyOutlined />}
                        onClick={() => setIsInviteModalOpen(true)}
                    >
                        {isBg ? "Имам код за покана" : "Have an Invite Code?"}
                    </Button>
                    <Button onClick={() => navigate("/profile")}>
                        {isBg ? "Моите курсове" : "My Courses"}
                    </Button>
                </Space>
            </div>

            {/* Header & Search Controls */}
            <Card style={{ marginBottom: 24 }}>
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        flexWrap: "wrap",
                        gap: 16,
                        marginBottom: 16
                    }}
                >
                    <div>
                        <Space align="center" size={10}>
                            <BookOutlined
                                style={{ fontSize: 22, color: "#1677ff" }}
                            />
                            <Title level={3} style={{ margin: 0 }}>
                                {isBg
                                    ? "Публични съвместни курсове"
                                    : "Public Collaborative Courses"}
                            </Title>
                            <Tag color="blue">{courses.length}</Tag>
                        </Space>
                        <div style={{ marginTop: 6 }}>
                            <Text type="secondary">
                                {isBg
                                    ? "Разглеждайте курсове, създадени от общността, решавайте тестове или подайте заявка да станете съсобственик."
                                    : "Browse community courses, practice quizzes, or request to join as an equal co-owner."}
                            </Text>
                        </div>
                    </div>
                </div>

                <Space wrap style={{ width: "100%" }} size="middle">
                    <Input
                        allowClear
                        prefix={<SearchOutlined style={{ color: "#bfbfbf" }} />}
                        placeholder={
                            isBg
                                ? "Търси по заглавие, предмет или тема..."
                                : "Search by course title, subject, or topic..."
                        }
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ width: 320, maxWidth: "100%" }}
                    />

                    <Select
                        allowClear
                        placeholder={
                            isBg ? "Всички предмети" : "Filter by subject"
                        }
                        options={subjectOptions}
                        value={selectedSubject}
                        onChange={(val) => setSelectedSubject(val)}
                        style={{ minWidth: 200 }}
                    />
                </Space>
            </Card>

            {/* Course Grid */}
            {loadingCourses ? (
                <div style={{ padding: 48, textAlign: "center" }}>
                    <Spin size="large" />
                </div>
            ) : fetchError ? (
                <Alert
                    type="error"
                    showIcon
                    message={
                        isBg
                            ? "Грешка при зареждане"
                            : "Error Loading Public Courses"
                    }
                    description={fetchError}
                />
            ) : filteredCourses.length === 0 ? (
                <Card>
                    <Empty
                        description={
                            courses.length === 0
                                ? isBg
                                    ? "Все още няма създадени публични курсове."
                                    : "No public courses have been created yet."
                                : isBg
                                    ? "Няма курсове, отговарящи на търсенето."
                                    : "No courses match your search filters."
                        }
                    />
                </Card>
            ) : (
                <Row gutter={[16, 16]}>
                    {filteredCourses.map((course) => {
                        const slug = getCourseSlug(course);
                        const topics = Array.isArray(course.topics)
                            ? course.topics
                            : [];
                        const questionCount = getCourseQuestionTotal(course);
                        const memberCount =
                            typeof course.memberCount === "number"
                                ? course.memberCount
                                : Array.isArray(course.members)
                                    ? course.members.length
                                    : 1;

                        const isMember = Boolean(course.isMember);
                        const hasPendingRequest = Boolean(
                            course.hasPendingJoinRequest
                        );

                        return (
                            <Col xs={24} md={12} key={slug}>
                                <Card
                                    hoverable
                                    style={{
                                        height: "100%",
                                        display: "flex",
                                        flexDirection: "column"
                                    }}
                                    styles={{
                                        body: {
                                            flex: 1,
                                            display: "flex",
                                            flexDirection: "column",
                                            justifyContent: "space-between"
                                        }
                                    }}
                                >
                                    <div>
                                        {/* Title & Subject */}
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "flex-start",
                                                gap: 8,
                                                marginBottom: 8
                                            }}
                                        >
                                            <Title
                                                level={4}
                                                style={{ margin: 0, fontSize: 17 }}
                                            >
                                                {course.title}
                                            </Title>
                                            <Tag color="geekblue">
                                                {course.subject}
                                            </Tag>
                                        </div>

                                        {/* Stats */}
                                        <Space
                                            size={[8, 6]}
                                            wrap
                                            style={{ marginBottom: 12 }}
                                        >
                                            <Tag
                                                icon={<TeamOutlined />}
                                                color="purple"
                                            >
                                                {memberCount}{" "}
                                                {isBg
                                                    ? memberCount === 1
                                                        ? "съсобственик"
                                                        : "съсобственици"
                                                    : memberCount === 1
                                                        ? "co-owner"
                                                        : "co-owners"}
                                            </Tag>

                                            <Text
                                                type="secondary"
                                                style={{ fontSize: 12 }}
                                            >
                                                {topics.length}{" "}
                                                {isBg
                                                    ? topics.length === 1
                                                        ? "тема"
                                                        : "теми"
                                                    : topics.length === 1
                                                        ? "topic"
                                                        : "topics"}{" "}
                                                · {questionCount}{" "}
                                                {isBg
                                                    ? questionCount === 1
                                                        ? "въпрос"
                                                        : "въпроса"
                                                    : questionCount === 1
                                                        ? "question"
                                                        : "questions"}
                                            </Text>
                                        </Space>

                                        {/* Topic Preview Pills */}
                                        {topics.length > 0 && (
                                            <div style={{ marginBottom: 16 }}>
                                                <Space size={[4, 4]} wrap>
                                                    {topics
                                                        .slice(0, 4)
                                                        .map((t) => (
                                                            <Tag
                                                                key={t.id}
                                                                style={{
                                                                    fontSize: 12
                                                                }}
                                                            >
                                                                {t.title}
                                                            </Tag>
                                                        ))}
                                                    {topics.length > 4 && (
                                                        <Tag
                                                            style={{
                                                                fontSize: 12
                                                            }}
                                                        >
                                                            +{topics.length - 4}
                                                        </Tag>
                                                    )}
                                                </Space>
                                            </div>
                                        )}
                                    </div>

                                    {/* Card Footer Actions */}
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            flexWrap: "wrap",
                                            gap: 8,
                                            paddingTop: 12,
                                            borderTop: "1px solid #f0f0f0"
                                        }}
                                    >
                                        <Button
                                            size="small"
                                            icon={<PlayCircleOutlined />}
                                            disabled={questionCount === 0}
                                            onClick={() => navigate("/")}
                                        >
                                            {isBg ? "Тествай" : "Practice Quiz"}
                                        </Button>

                                        {isMember ? (
                                            <Space size={6}>
                                                <Tag
                                                    icon={
                                                        <CheckCircleOutlined />
                                                    }
                                                    color="success"
                                                    style={{ margin: 0 }}
                                                >
                                                    {isBg
                                                        ? "Съсобственик"
                                                        : "Co-owner"}
                                                </Tag>
                                                <Button
                                                    size="small"
                                                    type="primary"
                                                    ghost
                                                    icon={<EditOutlined />}
                                                    onClick={() =>
                                                        navigate(
                                                            `/profile/courses/${encodeURIComponent(slug)}`
                                                        )
                                                    }
                                                >
                                                    {isBg
                                                        ? "Отвори"
                                                        : "Open Editor"}
                                                </Button>
                                            </Space>
                                        ) : hasPendingRequest ? (
                                            <Tag
                                                icon={<ClockCircleOutlined />}
                                                color="processing"
                                                style={{ margin: 0 }}
                                            >
                                                {isBg
                                                    ? "Изчаква гласуване"
                                                    : "Join Request Pending"}
                                            </Tag>
                                        ) : (
                                            <Button
                                                size="small"
                                                type="primary"
                                                icon={<UserAddOutlined />}
                                                disabled={!userId}
                                                onClick={() => {
                                                    setJoinReason("");
                                                    setJoinRequestCourse(
                                                        course
                                                    );
                                                }}
                                            >
                                                {isBg
                                                    ? "Заяви присъединяване"
                                                    : "Request to Join"}
                                            </Button>
                                        )}
                                    </div>
                                </Card>
                            </Col>
                        );
                    })}
                </Row>
            )}

            {/* Request to Join Proposal Modal */}
            <Modal
                open={Boolean(joinRequestCourse)}
                title={
                    <Space>
                        <AuditOutlined />
                        <span>
                            {isBg
                                ? "Заявка за присъединяване като съсобственик"
                                : "Request to Join as Co-Owner"}
                        </span>
                    </Space>
                }
                okText={isBg ? "Изпрати заявка" : "Submit Request"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={submittingJoinRequest}
                onOk={handleSubmitJoinProposal}
                onCancel={() => {
                    setJoinRequestCourse(null);
                    setJoinReason("");
                }}
                destroyOnClose
            >
                {joinRequestCourse && (
                    <Space
                        direction="vertical"
                        style={{ width: "100%", marginTop: 8 }}
                        size="middle"
                    >
                        <Alert
                            type="info"
                            showIcon
                            message={
                                isBg
                                    ? `Заявката ви за „${joinRequestCourse.title}“ ще бъде гласувана с мнозинство от настоящите съсобственици.`
                                    : `Your request to join "${joinRequestCourse.title}" will be put to a majority vote by the current co-owners.`
                            }
                        />

                        <div>
                            <Text
                                strong
                                style={{ display: "block", marginBottom: 6 }}
                            >
                                {isBg
                                    ? "Кратко съобщение до съсобствениците (по избор)"
                                    : "Message to co-owners (optional)"}
                            </Text>
                            <TextArea
                                rows={3}
                                maxLength={300}
                                showCount
                                value={joinReason}
                                onChange={(e) => setJoinReason(e.target.value)}
                                placeholder={
                                    isBg
                                        ? "напр. Уча в същата група и искам да добавя въпроси по темата..."
                                        : "e.g., I'm in the same class and would love to help add practice questions..."
                                }
                            />
                        </div>
                    </Space>
                )}
            </Modal>

            {/* Direct Join via Invite Code Modal */}
            <Modal
                open={isInviteModalOpen}
                title={
                    isBg
                        ? "Присъединяване с код за покана"
                        : "Join Directly with Invite Code"
                }
                okText={isBg ? "Присъедини се" : "Join Course"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={joiningWithCode}
                onOk={handleDirectJoinByCode}
                onCancel={() => {
                    setIsInviteModalOpen(false);
                    setInviteInput("");
                }}
                destroyOnClose
            >
                <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
                    <Text type="secondary">
                        {isBg
                            ? "Ако имате връзка за покана или 8-символен код, можете да станете съсобственик веднага без гласуване."
                            : "If a co-owner shared an invite link or 8-character code with you, paste it below to join immediately."}
                    </Text>
                    <Input
                        size="large"
                        placeholder="e.g., A1B2C3D4 or https://.../join/A1B2C3D4"
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        onPressEnter={handleDirectJoinByCode}
                    />
                </Space>
            </Modal>
        </div>
    );
}