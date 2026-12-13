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

function getCourseId(course) {
    return course?._id != null ? String(course._id).trim() : "";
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

function getTaxonomyId(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return ref._id ? String(ref._id).trim() : "";
    return String(ref).trim();
}

function getTaxonomyName(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return String(ref.name || "").trim();
    return "";
}

/**
 * Displays public collaborative courses using MongoDB `_id` identifiers, allowing
 * users to browse, join via invite code, or submit a `join_course` proposal.
 *
 * @returns {JSX.Element}
 */
export default function PublicCoursesPage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, loading: profileLoading } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [disciplines, setDisciplines] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [fetchError, setFetchError] = useState(null);

    const [searchQuery, setSearchQuery] = useState("");
    const [selectedDepartmentId, setSelectedDepartmentId] = useState(undefined);
    const [selectedDisciplineId, setSelectedDisciplineId] = useState(undefined);

    const [joinRequestCourse, setJoinRequestCourse] = useState(null);
    const [joinReason, setJoinReason] = useState("");
    const [submittingJoinRequest, setSubmittingJoinRequest] = useState(false);

    const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
    const [inviteInput, setInviteInput] = useState("");
    const [joiningWithCode, setJoiningWithCode] = useState(false);

    const fetchTaxonomies = useCallback(async (signal) => {
        try {
            const res = await fetch(`${API_BASE}/api/course-taxonomies`, { signal });
            if (!res.ok) return;
            const data = await res.json();
            if (!signal?.aborted) {
                setDisciplines(Array.isArray(data.disciplines) ? data.disciplines : []);
                setDepartments(Array.isArray(data.departments) ? data.departments : []);
            }
        } catch (err) {
            if (err?.name === "AbortError") return;
        }
    }, []);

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
        fetchTaxonomies(controller.signal);
        fetchPublicCourses(controller.signal);
        return () => controller.abort();
    }, [profileLoading, fetchTaxonomies, fetchPublicCourses]);

    const disciplineById = useMemo(() => {
        const map = new Map();
        for (const d of disciplines) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [disciplines]);

    const departmentById = useMemo(() => {
        const map = new Map();
        for (const d of departments) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [departments]);

    const subscribedIdsKey = useMemo(
        () =>
            courses
                .map((c) => getCourseId(c))
                .filter(Boolean)
                .sort()
                .join(","),
        [courses]
    );

    useEffect(() => {
        if (!subscribedIdsKey) return;
        const courseIds = subscribedIdsKey.split(",");

        const subscribeAll = () => {
            for (const courseId of courseIds) {
                socket.emit("course:subscribe", { courseId });
            }
        };

        subscribeAll();
        socket.on("connect", subscribeAll);

        const handleCourseUpdated = (payload = {}) => {
            const incoming = payload.course;
            const updatedId = incoming?._id
                ? String(incoming._id)
                : payload.courseId != null
                    ? String(payload.courseId)
                    : "";
            if (!updatedId || !incoming) return;

            setCourses((prev) =>
                prev.map((existing) => {
                    if (getCourseId(existing) !== updatedId) {
                        return existing;
                    }

                    const members = Array.isArray(incoming.members)
                        ? incoming.members
                        : existing.members || [];
                    const isMember = Boolean(
                        userId && members.some((m) => String(m?.userId) === String(userId))
                    );

                    const openJoinProposal =
                        userId && Array.isArray(incoming.proposals)
                            ? incoming.proposals.find(
                                (p) =>
                                    p?.type === "join_course" &&
                                    String(p?.targetUserId) === String(userId) &&
                                    p?.status === "open"
                            )
                            : null;

                    return {
                        ...existing,
                        title: incoming.title ?? existing.title,
                        disciplineId:
                            incoming.disciplineId !== undefined
                                ? incoming.disciplineId
                                : existing.disciplineId,
                        departmentId:
                            incoming.departmentId !== undefined
                                ? incoming.departmentId
                                : existing.departmentId,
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
                            : openJoinProposal?._id || null
                    };
                })
            );
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", subscribeAll);
            socket.off("course:updated", handleCourseUpdated);
            for (const courseId of courseIds) {
                socket.emit("course:unsubscribe", { courseId });
            }
        };
    }, [subscribedIdsKey, userId]);

    const departmentOptions = useMemo(() => {
        return departments
            .map((dept) => ({
                label: dept.name,
                value: String(dept._id)
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [departments]);

    const disciplineOptions = useMemo(() => {
        const filtered = selectedDepartmentId
            ? disciplines.filter(
                (disc) =>
                    !disc.departmentId ||
                    String(disc.departmentId) === String(selectedDepartmentId)
            )
            : disciplines;
        return filtered
            .map((disc) => ({
                label: disc.name,
                value: String(disc._id)
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [disciplines, selectedDepartmentId]);

    const handleDepartmentFilterChange = (val) => {
        const nextDeptId = val || undefined;
        setSelectedDepartmentId(nextDeptId);

        if (nextDeptId && selectedDisciplineId) {
            const disc = disciplineById.get(String(selectedDisciplineId));
            if (disc?.departmentId && String(disc.departmentId) !== String(nextDeptId)) {
                setSelectedDisciplineId(undefined);
            }
        }
    };

    const filteredCourses = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return courses.filter((c) => {
            const deptId = getTaxonomyId(c.departmentId);
            const discId = getTaxonomyId(c.disciplineId);

            if (selectedDepartmentId && deptId !== String(selectedDepartmentId)) {
                return false;
            }

            if (selectedDisciplineId && discId !== String(selectedDisciplineId)) {
                return false;
            }

            if (!q) return true;

            const deptName =
                getTaxonomyName(c.departmentId) ||
                departmentById.get(deptId)?.name ||
                "";
            const discName =
                getTaxonomyName(c.disciplineId) ||
                disciplineById.get(discId)?.name ||
                "";

            const titleMatch = c.title?.toLowerCase().includes(q);
            const deptMatch = deptName.toLowerCase().includes(q);
            const discMatch = discName.toLowerCase().includes(q);
            const topicMatch = Array.isArray(c.topics)
                ? c.topics.some((t) => t?.title?.toLowerCase().includes(q))
                : false;

            return Boolean(titleMatch || deptMatch || discMatch || topicMatch);
        });
    }, [
        courses,
        searchQuery,
        selectedDepartmentId,
        selectedDisciplineId,
        departmentById,
        disciplineById
    ]);

    const handleSubmitJoinProposal = async () => {
        if (!joinRequestCourse || !userId) return;
        const courseId = getCourseId(joinRequestCourse);
        if (!courseId) return;

        setSubmittingJoinRequest(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(courseId)}/proposals`,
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
                    getCourseId(c) === courseId
                        ? {
                            ...c,
                            hasPendingJoinRequest: true,
                            pendingJoinProposalId: data.proposal?._id || null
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

            const joinedCourseId = getCourseId(data.course);
            if (joinedCourseId) {
                setCourses((prev) =>
                    prev.map((c) =>
                        getCourseId(c) === joinedCourseId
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
                                ? "Търси по заглавие, департамент или дисциплина..."
                                : "Search by course title, department, or discipline..."
                        }
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ width: 320, maxWidth: "100%" }}
                    />

                    <Select
                        allowClear
                        showSearch
                        placeholder={
                            isBg ? "Всички департаменти" : "Filter by department"
                        }
                        options={departmentOptions}
                        value={selectedDepartmentId}
                        onChange={handleDepartmentFilterChange}
                        filterOption={(input, option) =>
                            (option?.label || "")
                                .toLowerCase()
                                .includes(input.toLowerCase())
                        }
                        style={{ minWidth: 200 }}
                    />

                    <Select
                        allowClear
                        showSearch
                        placeholder={
                            isBg ? "Всички дисциплини" : "Filter by discipline"
                        }
                        options={disciplineOptions}
                        value={selectedDisciplineId}
                        onChange={(val) => setSelectedDisciplineId(val || undefined)}
                        filterOption={(input, option) =>
                            (option?.label || "")
                                .toLowerCase()
                                .includes(input.toLowerCase())
                        }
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
                        const courseId = getCourseId(course);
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

                        const deptId = getTaxonomyId(course.departmentId);
                        const discId = getTaxonomyId(course.disciplineId);
                        const deptName =
                            getTaxonomyName(course.departmentId) ||
                            departmentById.get(deptId)?.name ||
                            "";
                        const discName =
                            getTaxonomyName(course.disciplineId) ||
                            disciplineById.get(discId)?.name ||
                            "";

                        const isMember = Boolean(course.isMember);
                        const hasPendingRequest = Boolean(
                            course.hasPendingJoinRequest
                        );

                        return (
                            <Col xs={24} md={12} key={courseId}>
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
                                        </div>

                                        {(deptName || discName) && (
                                            <Space
                                                size={[6, 6]}
                                                wrap
                                                style={{ marginBottom: 10 }}
                                            >
                                                {deptName && (
                                                    <Tag
                                                        color="cyan"
                                                        style={{ margin: 0 }}
                                                    >
                                                        {isBg
                                                            ? `Департамент: ${deptName}`
                                                            : `Department: ${deptName}`}
                                                    </Tag>
                                                )}
                                                {discName && (
                                                    <Tag
                                                        color="geekblue"
                                                        style={{ margin: 0 }}
                                                    >
                                                        {isBg
                                                            ? `Дисциплина: ${discName}`
                                                            : `Discipline: ${discName}`}
                                                    </Tag>
                                                )}
                                            </Space>
                                        )}

                                        <Space
                                            size={[8, 6]}
                                            wrap
                                            style={{ marginBottom: 14 }}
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
                                    </div>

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
                                                            `/profile/courses/${encodeURIComponent(courseId)}`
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
                destroyOnHidden
            >
                <div style={{ marginTop: 12 }}>
                    <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 14 }}
                        message={
                            isBg
                                ? "Вашата заявка ще бъде изпратена до съсобствениците на курса за гласуване с мнозинство."
                                : "Your request will be sent to the course co-owners for a majority vote."
                        }
                    />
                    <Text strong style={{ display: "block", marginBottom: 6 }}>
                        {isBg
                            ? "Причина / съобщение (по избор):"
                            : "Reason / note (optional):"}
                    </Text>
                    <TextArea
                        rows={3}
                        maxLength={300}
                        showCount
                        value={joinReason}
                        onChange={(e) => setJoinReason(e.target.value)}
                        placeholder={
                            isBg
                                ? "Напр. Искам да добавя въпроси по нова тема..."
                                : "e.g., I'd like to contribute questions on a new topic..."
                        }
                    />
                </div>
            </Modal>

            {/* Join via Invite Code Modal */}
            <Modal
                open={isInviteModalOpen}
                title={
                    <Space>
                        <KeyOutlined />
                        <span>
                            {isBg
                                ? "Присъединяване с код за покана"
                                : "Join with Invite Code"}
                        </span>
                    </Space>
                }
                okText={isBg ? "Присъедини се" : "Join Course"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={joiningWithCode}
                onOk={handleDirectJoinByCode}
                onCancel={() => {
                    setIsInviteModalOpen(false);
                    setInviteInput("");
                }}
                destroyOnHidden
            >
                <div style={{ marginTop: 12 }}>
                    <Text style={{ display: "block", marginBottom: 8 }}>
                        {isBg
                            ? "Въведете код за покана или пълна връзка /join/..."
                            : "Enter an invite code or full /join/... link:"}
                    </Text>
                    <Input
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        onPressEnter={handleDirectJoinByCode}
                        placeholder={
                            isBg
                                ? "напр. A1B2C3D4"
                                : "e.g., A1B2C3D4"
                        }
                    />
                </div>
            </Modal>
        </div>
    );
}