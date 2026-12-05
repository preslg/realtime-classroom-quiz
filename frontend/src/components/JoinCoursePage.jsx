import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Card, Result, Space, Spin, Typography } from "antd";
import { ArrowLeftOutlined, EditOutlined, TeamOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function JoinCoursePage() {
    const { inviteCode } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, loading: profileLoading } = useUserProfile();

    const [status, setStatus] = useState("joining"); // "joining" | "joined" | "error"
    const [errorMessage, setErrorMessage] = useState("");
    const [joinedCourse, setJoinedCourse] = useState(null);
    const [alreadyMember, setAlreadyMember] = useState(false);

    const attemptedKeyRef = useRef(null);

    useEffect(() => {
        if (profileLoading) return;

        const cleanCode = String(inviteCode || "").trim().toUpperCase();
        if (!cleanCode) {
            setStatus("error");
            setErrorMessage(
                isBg
                    ? "Липсва валиден код за покана в адреса."
                    : "No invite code was provided in the link."
            );
            return;
        }

        if (!userId) {
            setStatus("error");
            setErrorMessage(
                isBg
                    ? "Потребителският профил не е инициализиран."
                    : "User profile is not ready yet."
            );
            return;
        }

        const attemptKey = `${userId}:${cleanCode}`;
        if (attemptedKeyRef.current === attemptKey) {
            return;
        }
        attemptedKeyRef.current = attemptKey;

        let cancelled = false;
        let redirectTimer = null;

        async function joinCourse() {
            setStatus("joining");
            setErrorMessage("");

            try {
                const res = await fetch(`${API_BASE}/api/courses/join`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        inviteCode: cleanCode
                    })
                });

                const data = await res.json();
                if (!res.ok) {
                    throw new Error(
                        data.error ||
                            (isBg
                                ? "Неуспешно присъединяване към курса."
                                : "Could not join collaborative course.")
                    );
                }

                if (cancelled) return;

                const course = data.course || null;
                setJoinedCourse(course);
                setAlreadyMember(Boolean(data.alreadyMember));
                setStatus("joined");

                const targetSlug = course?.slug || course?.id;
                if (targetSlug) {
                    redirectTimer = setTimeout(() => {
                        if (!cancelled) {
                            navigate(`/profile/courses/${encodeURIComponent(targetSlug)}`, {
                                replace: true
                            });
                        }
                    }, 900);
                }
            } catch (err) {
                if (cancelled) return;
                setStatus("error");
                setErrorMessage(
                    err?.message ||
                        (isBg
                            ? "Кодът за покана е невалиден или изтекъл."
                            : "This invite link is invalid or expired.")
                );
            }
        }

        joinCourse();

        return () => {
            cancelled = true;
            if (redirectTimer) {
                clearTimeout(redirectTimer);
            }
        };
    }, [inviteCode, userId, profileLoading, navigate, isBg]);

    const handleRetry = () => {
        attemptedKeyRef.current = null;
        setStatus("joining");
        setErrorMessage("");
        // Re-trigger effect by replacing with normalized code
        const cleanCode = String(inviteCode || "").trim().toUpperCase();
        if (cleanCode && cleanCode !== inviteCode) {
            navigate(`/join/${encodeURIComponent(cleanCode)}`, { replace: true });
        } else if (userId && cleanCode) {
            attemptedKeyRef.current = null;
            setStatus("joining");
            (async () => {
                try {
                    const res = await fetch(`${API_BASE}/api/courses/join`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, inviteCode: cleanCode })
                    });
                    const data = await res.json();
                    if (!res.ok) {
                        throw new Error(data.error || "Failed to join course");
                    }
                    setJoinedCourse(data.course || null);
                    setAlreadyMember(Boolean(data.alreadyMember));
                    setStatus("joined");
                    const targetSlug = data.course?.slug || data.course?.id;
                    if (targetSlug) {
                        navigate(`/profile/courses/${encodeURIComponent(targetSlug)}`, {
                            replace: true
                        });
                    }
                } catch (err) {
                    setStatus("error");
                    setErrorMessage(err?.message || "Failed to join course");
                }
            })();
        }
    };

    const targetSlug = joinedCourse?.slug || joinedCourse?.id;

    return (
        <div
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flex: 1,
                padding: "32px 16px"
            }}
        >
            <Card style={{ width: "100%", maxWidth: 520 }}>
                {profileLoading || status === "joining" ? (
                    <div style={{ padding: "36px 16px", textAlign: "center" }}>
                        <Spin size="large" />
                        <Title level={4} style={{ marginTop: 20, marginBottom: 6 }}>
                            {isBg
                                ? "Присъединяване към курса..."
                                : "Joining collaborative course..."}
                        </Title>
                        <Text type="secondary">
                            {isBg
                                ? "Проверяваме кода за покана и активираме достъпа ви за добавяне на въпроси."
                                : "Validating your invite code and subscribing your profile."}
                        </Text>
                    </div>
                ) : status === "joined" ? (
                    <Result
                        status="success"
                        icon={<TeamOutlined style={{ color: "#1677ff" }} />}
                        title={
                            alreadyMember
                                ? isBg
                                    ? "Вече сте съавтор в курса"
                                    : "Already Subscribed"
                                : isBg
                                    ? "Успешно се присъединихте!"
                                    : "Joined Collaborative Course!"
                        }
                        subTitle={
                            joinedCourse?.title
                                ? isBg
                                    ? `Пренасочваме ви към редактора на „${joinedCourse.title}“...`
                                    : `Redirecting you to the editor for "${joinedCourse.title}"...`
                                : isBg
                                    ? "Пренасочваме ви към редактора на курса..."
                                    : "Redirecting you to the course editor..."
                        }
                        extra={
                            targetSlug && (
                                <Button
                                    type="primary"
                                    icon={<EditOutlined />}
                                    onClick={() =>
                                        navigate(
                                            `/profile/courses/${encodeURIComponent(targetSlug)}`,
                                            { replace: true }
                                        )
                                    }
                                >
                                    {isBg ? "Отвори редактора сега" : "Open Editor Now"}
                                </Button>
                            )
                        }
                    />
                ) : (
                    <Space direction="vertical" style={{ width: "100%" }} size="large">
                        <Alert
                            type="error"
                            showIcon
                            message={
                                isBg
                                    ? "Неуспешно присъединяване"
                                    : "Unable to Join Course"
                            }
                            description={errorMessage}
                        />

                        <Space wrap>
                            <Button type="primary" onClick={handleRetry}>
                                {isBg ? "Опитай отново" : "Try Again"}
                            </Button>
                            <Button
                                icon={<ArrowLeftOutlined />}
                                onClick={() => navigate("/profile")}
                            >
                                {isBg ? "Към профила" : "Go to Profile"}
                            </Button>
                        </Space>
                    </Space>
                )}
            </Card>
        </div>
    );
}