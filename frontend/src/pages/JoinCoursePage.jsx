import React, { useCallback, useEffect, useRef, useState } from "react";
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
    const attemptedKeyRef = useRef("");

    const [status, setStatus] = useState("joining"); // "joining" | "joined" | "error"
    const [errorMessage, setErrorMessage] = useState("");
    const [joinedCourse, setJoinedCourse] = useState(null);
    const [alreadyMember, setAlreadyMember] = useState(false);

    const redeemInvite = useCallback(
        async (signal) => {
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

            setStatus("joining");
            setErrorMessage("");

            try {
                const res = await fetch(`${API_BASE}/api/courses/join`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, inviteCode }),
                    signal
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

                if (signal?.aborted) return;

                const course = data.course || null;
                const isExistingMember = Boolean(data.alreadyMember);
                setJoinedCourse(course);
                setAlreadyMember(isExistingMember);
                setStatus("joined");

                message.success(
                    isExistingMember
                        ? isBg
                            ? "Вече сте съсобственик в този курс."
                            : "You are already a co-owner of this course."
                        : isBg
                            ? "Присъединихте се като съсобственик!"
                            : "Joined course as a co-owner!"
                );

                const targetCourseId = getTargetCourseId(course);
                if (targetCourseId) {
                    setTimeout(() => {
                        if (!signal?.aborted) {
                            navigate(
                                `/profile/courses/${encodeURIComponent(targetCourseId)}`,
                                { replace: true }
                            );
                        }
                    }, 700);
                }
            } catch (err) {
                if (err?.name === "AbortError" || signal?.aborted) return;
                setStatus("error");
                setErrorMessage(
                    err.message ||
                        (isBg
                            ? "Неуспешно присъединяване към курса."
                            : "Failed to join course.")
                );
            }
        },
        [inviteCode, userId, isBg, navigate]
    );

    useEffect(() => {
        if (profileLoading) return;

        const attemptKey = `${userId || ""}:${inviteCode}`;
        if (attemptedKeyRef.current === attemptKey) return;
        attemptedKeyRef.current = attemptKey;

        const controller = new AbortController();
        redeemInvite(controller.signal);
        return () => controller.abort();
    }, [profileLoading, userId, inviteCode, redeemInvite]);

    const handleRetry = () => {
        attemptedKeyRef.current = "";
        redeemInvite();
    };

    const targetCourseId = getTargetCourseId(joinedCourse);

    return (
        <div
            style={{
                maxWidth: 640,
                width: "100%",
                margin: "0 auto",
                padding: "48px 16px"
            }}
        >
            <Card>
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
                                    <KeyOutlined />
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
                                    ? "Вече сте съсобственик"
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
    );
}