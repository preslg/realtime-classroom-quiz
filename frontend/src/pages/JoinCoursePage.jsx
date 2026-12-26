import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Result,
    Space,
    Spin,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
    CheckCircleOutlined,
    KeyOutlined,
    ReloadOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const JOIN_NAVY_STYLES = `
.join-navy-card.ant-card {
    background: var(--collab-navy-bg, #001529) !important;
    border: 1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    border-top: 3px solid var(--collab-navy-accent, #1677ff) !important;
    box-shadow: 0 12px 32px rgba(0, 8, 20, 0.45);
    color: #ffffff !important;
}

.join-navy-card.ant-card .ant-card-body {
    background: transparent !important;
    color: #ffffff !important;
}

.join-navy-card .ant-result-title,
.join-navy-card .ant-result-subtitle,
.join-navy-card .ant-typography {
    color: #ffffff !important;
}

.join-navy-card code.ant-typography {
    background: var(--collab-navy-surface, #092b4d) !important;
    color: var(--collab-navy-text-light, #91caff) !important;
    border: 1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16));
}

.join-navy-card .ant-btn-default {
    background: var(--collab-navy-surface, #092b4d) !important;
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: #ffffff !important;
}

.join-navy-card .ant-alert-info {
    background: var(--collab-navy-surface, #092b4d) !important;
    border: 1px solid rgba(22, 119, 255, 0.45) !important;
    color: #ffffff !important;
}

.join-navy-card .ant-alert-info .ant-alert-message,
.join-navy-card .ant-alert-info .ant-alert-icon {
    color: var(--collab-navy-text-light, #91caff) !important;
}
`;

function normalizeInviteCode(rawCode) {
    return typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
}

function getTargetCourseId(course) {
    const raw = course?._id ?? course?.id ?? course?.slug ?? "";
    return String(raw).trim();
}

export default function JoinCoursePage() {
    const { inviteCode: rawInviteCode } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, loading: profileLoading } = useUserProfile();

    const inviteCode = normalizeInviteCode(rawInviteCode);
    const redirectTimerRef = useRef(null);
    const [attemptTrigger, setAttemptTrigger] = useState(0);

    const [status, setStatus] = useState("joining"); // "joining" | "joined" | "error"
    const [errorMessage, setErrorMessage] = useState("");
    const [joinedCourse, setJoinedCourse] = useState(null);
    const [alreadyMember, setAlreadyMember] = useState(false);

    useEffect(() => {
        return () => {
            if (redirectTimerRef.current) {
                window.clearTimeout(redirectTimerRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (profileLoading) return;

        if (redirectTimerRef.current) {
            window.clearTimeout(redirectTimerRef.current);
            redirectTimerRef.current = null;
        }

        if (!inviteCode) {
            setStatus("error");
            setErrorMessage(
                isBg
                    ? "Липсва код за покана във връзката."
                    : "Missing invite code in URL."
            );
            return;
        }

        if (!userId) {
            setStatus("error");
            setErrorMessage(
                isBg
                    ? "Профилът не е наличен. Презаредете страницата или възстановете профила си."
                    : "User profile is not available. Reload the page or recover your profile."
            );
            return;
        }

        const controller = new AbortController();
        let cancelled = false;

        async function run() {
            setStatus("joining");
            setErrorMessage("");

            try {
                const res = await fetch(`${API_BASE}/api/courses/join`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, inviteCode }),
                    signal: controller.signal
                });

                const data = await res.json();
                if (!res.ok) {
                    throw new Error(
                        data.error ||
                            (isBg
                                ? "Невалиден или изтекъл код за покана."
                                : "Invalid or expired invite code.")
                    );
                }

                if (cancelled) return;

                const course = data.course || null;
                const isExistingMember = Boolean(data.alreadyMember);
                const targetCourseId = getTargetCourseId(course);

                setJoinedCourse(course);
                setAlreadyMember(isExistingMember);
                setStatus("joined");

                message.success(
                    isExistingMember
                        ? isBg
                            ? "Вече сте участник в този курс."
                            : "You are already a co-owner of this course."
                        : isBg
                            ? "Присъединихте се в курса!"
                            : "Joined course as a co-owner!"
                );

                if (targetCourseId) {
                    redirectTimerRef.current = window.setTimeout(() => {
                        navigate(
                            `/profile/courses/${encodeURIComponent(targetCourseId)}`,
                            { replace: true }
                        );
                    }, 700);
                }
            } catch (err) {
                if (err?.name === "AbortError" || cancelled) return;
                setStatus("error");
                setErrorMessage(
                    err.message ||
                        (isBg
                            ? "Неуспешно присъединяване към курса."
                            : "Failed to join course.")
                );
            }
        }

        run();

        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [profileLoading, userId, inviteCode, attemptTrigger, isBg, navigate]);

    const handleRetry = () => {
        setAttemptTrigger((prev) => prev + 1);
    };

    const targetCourseId = getTargetCourseId(joinedCourse);

    return (
        <div
            className="collab-page-shell"
            style={{
                minHeight: "100vh",
                padding: "48px 16px"
            }}
        >
            <style>{JOIN_NAVY_STYLES}</style>
            <div
                style={{
                    maxWidth: 640,
                    width: "100%",
                    margin: "0 auto"
                }}
            >
                <Card className="join-navy-card collab-navy-card">
                    {(profileLoading || status === "joining") && (
                        <div style={{ padding: "36px 16px", textAlign: "center" }}>
                            <Spin size="large" />
                            <div style={{ marginTop: 16 }}>
                                <Text strong style={{ fontSize: 16 }}>
                                    {isBg
                                        ? "Присъединяване към съвместния курс..."
                                        : "Joining collaborative course..."}
                                </Text>
                            </div>
                            {inviteCode && (
                                <div style={{ marginTop: 8 }}>
                                    <Space size={6}>
                                        <KeyOutlined style={{ color: "var(--collab-navy-text-light, #91caff)" }} />
                                        <Text code>{inviteCode}</Text>
                                    </Space>
                                </div>
                            )}
                        </div>
                    )}

                    {!profileLoading && status === "joined" && (
                        <Result
                            status="success"
                            icon={
                                <CheckCircleOutlined
                                    style={{ color: "#52c41a" }}
                                />
                            }
                            title={
                                alreadyMember
                                    ? isBg
                                        ? "Вече сте участник"
                                        : "Already a Co-Owner"
                                    : isBg
                                        ? "Успешно присъединяване!"
                                        : "Joined as Co-Owner!"
                            }
                            subTitle={
                                joinedCourse?.title
                                    ? isBg
                                        ? `Отваряне на редактора за „${joinedCourse.title}“...`
                                        : `Opening editor for "${joinedCourse.title}"...`
                                    : isBg
                                        ? "Пренасочване към редактора на курса..."
                                        : "Redirecting to course editor..."
                            }
                            extra={
                                targetCourseId ? (
                                    <Button
                                        type="primary"
                                        onClick={() =>
                                            navigate(
                                                `/profile/courses/${encodeURIComponent(targetCourseId)}`,
                                                { replace: true }
                                            )
                                        }
                                    >
                                        {isBg
                                            ? "Отвори редактора сега"
                                            : "Open Course Editor Now"}
                                    </Button>
                                ) : (
                                    <Button
                                        type="primary"
                                        onClick={() => navigate("/profile")}
                                    >
                                        {isBg ? "Към моите курсове" : "Go to My Courses"}
                                    </Button>
                                )
                            }
                        />
                    )}

                    {!profileLoading && status === "error" && (
                        <Result
                            status="error"
                            title={
                                isBg
                                    ? "Неуспешно присъединяване"
                                    : "Could Not Join Course"
                            }
                            subTitle={
                                errorMessage ||
                                (isBg
                                    ? "Връзката за покана е невалидна или изтекла."
                                    : "This invite link is invalid or expired.")
                            }
                            extra={
                                <Space wrap>
                                    <Button
                                        type="primary"
                                        icon={<ReloadOutlined />}
                                        onClick={handleRetry}
                                    >
                                        {isBg ? "Опитай отново" : "Try Again"}
                                    </Button>
                                    <Button onClick={() => navigate("/profile")}>
                                        {isBg ? "Моят профил" : "My Profile"}
                                    </Button>
                                    <Button
                                        icon={<ArrowLeftOutlined />}
                                        onClick={() => navigate("/public-courses")}
                                    >
                                        {isBg
                                            ? "Публични курсове"
                                            : "Public Courses"}
                                    </Button>
                                </Space>
                            }
                        />
                    )}

                    {inviteCode && status === "error" && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginTop: 16 }}
                            message={
                                isBg
                                    ? `Използван код: ${inviteCode}`
                                    : `Invite code attempted: ${inviteCode}`
                            }
                        />
                    )}
                </Card>
            </div>
        </div>
    );
}