import React, { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Checkbox,
    Divider,
    Input,
    Space,
    Typography,
    message
} from "antd";
import {
    CheckCircleOutlined,
    CopyOutlined,
    KeyOutlined,
    LockOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text, Paragraph } = Typography;

export default function ProfileSetupScreen() {
    const navigate = useNavigate();
    const location = useLocation();
    const { lang } = useLanguage();
    const t = TRANSLATIONS[lang];
    const isBg = lang === "bg";

    const {
        profile,
        creating,
        recovering,
        createProfile,
        recoverProfile
    } = useUserProfile();

    const redirectTo = location.state?.from
        ? `${location.state.from.pathname}${location.state.from.search || ""}`
        : "/";

    const [mode, setMode] = useState("intro"); // "intro" | "recover"
    const [createdProfile, setCreatedProfile] = useState(null);
    const [codeSavedConfirmed, setCodeSavedConfirmed] = useState(false);
    const [recoveryInput, setRecoveryInput] = useState("");
    const [errorMessage, setErrorMessage] = useState(null);

    if (profile && !createdProfile) {
        return <Navigate to={redirectTo} replace />;
    }

    const handleCreateProfile = async () => {
        if (creating) return;
        setErrorMessage(null);

        try {
            const newProfile = await createProfile();
            setCreatedProfile(newProfile);
            setCodeSavedConfirmed(false);
        } catch (err) {
            setErrorMessage(
                err?.message ||
                    t.profileCreateError ||
                    (isBg
                        ? "Неуспешно създаване на профил."
                        : "Unable to generate profile.")
            );
        }
    };

    const handleCopyCode = async () => {
        if (!createdProfile?.recoveryCode) return;
        try {
            await navigator.clipboard.writeText(createdProfile.recoveryCode);
            message.success(
                t.recoveryCodeCopied ||
                    (isBg
                        ? "Кодът за възстановяване е копиран"
                        : "Recovery code copied")
            );
        } catch {
            message.warning(
                t.recoveryCodeCopyFailed ||
                    (isBg
                        ? "Автоматичното копиране не успя — запишете кода ръчно."
                        : "Copy failed — please save the code manually.")
            );
        }
    };

    const handleContinueAfterCreation = () => {
        if (!codeSavedConfirmed) return;
        navigate(redirectTo, { replace: true });
    };

    const handleRecoverSubmit = async (e) => {
        if (e) e.preventDefault();
        const trimmed = recoveryInput.trim().toUpperCase();
        if (!trimmed || recovering) return;

        setErrorMessage(null);

        try {
            await recoverProfile(trimmed);
            message.success(
                t.profileRestored ||
                    (isBg ? "Профилът е възстановен" : "Profile restored")
            );
            navigate(redirectTo, { replace: true });
        } catch (err) {
            setErrorMessage(
                err?.message ||
                    t.invalidRecoveryCode ||
                    (isBg
                        ? "Невалиден код за възстановяване."
                        : "Invalid recovery code.")
            );
        }
    };

    return (
        <div
            style={{
                padding: "24px 16px 48px",
                maxWidth: 520,
                margin: "0 auto",
                width: "100%",
                boxSizing: "border-box"
            }}
        >
            {createdProfile ? (
                <Card>
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                        <Space align="center" size={10}>
                            <CheckCircleOutlined
                                style={{ fontSize: 22, color: "#52c41a" }}
                            />
                            <Title level={4} style={{ margin: 0 }}>
                                {t.profileCreatedTitle ||
                                    (isBg
                                        ? "Профилът е създаден — запазете кода си"
                                        : "Profile Created — Save Your Code")}
                            </Title>
                        </Space>

                        <Paragraph type="secondary" style={{ margin: 0 }}>
                            {t.recoveryCodeWarning ||
                                (isBg
                                    ? "Този код за възстановяване е единственият начин да възстановите профила и достъпа си до курсовете, ако изчистите данните на браузъра или смените устройството."
                                    : "We do not require an email or password. This recovery code is the only way to restore your profile and course access if you clear browser data or switch devices.")}
                        </Paragraph>

                        <div
                            style={{
                                background: "#f6ffed",
                                border: "1px solid #b7eb8f",
                                borderRadius: 8,
                                padding: "14px 16px",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                flexWrap: "wrap"
                            }}
                        >
                            <Text
                                code
                                style={{
                                    fontSize: 20,
                                    fontWeight: 700,
                                    letterSpacing: 1.5,
                                    color: "#237804",
                                    background: "transparent",
                                    border: "none",
                                    padding: 0
                                }}
                            >
                                {createdProfile.recoveryCode}
                            </Text>

                            <Button
                                icon={<CopyOutlined />}
                                onClick={handleCopyCode}
                            >
                                {t.copyCode || (isBg ? "Копирай" : "Copy")}
                            </Button>
                        </div>

                        <Checkbox
                            checked={codeSavedConfirmed}
                            onChange={(e) => setCodeSavedConfirmed(e.target.checked)}
                        >
                            {t.confirmRecoveryCodeSaved ||
                                (isBg
                                    ? "Запазих кода си за възстановяване на сигурно място"
                                    : "I have saved my recovery code in a safe place")}
                        </Checkbox>

                        <Button
                            type="primary"
                            size="large"
                            block
                            disabled={!codeSavedConfirmed}
                            onClick={handleContinueAfterCreation}
                        >
                            {t.continueAction || (isBg ? "Продължи" : "Continue")}
                        </Button>
                    </Space>
                </Card>
            ) : mode === "intro" ? (
                <Card>
                    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                        <Space align="center" size={10}>
                            <LockOutlined style={{ fontSize: 22, color: "#1677ff" }} />
                            <Title level={4} style={{ margin: 0 }}>
                                {t.profileSetupTitle ||
                                    (isBg
                                        ? "Необходим е профил за създаване и съвместна работа"
                                        : "Profile Required to Create & Collaborate")}
                            </Title>
                        </Space>

                        <Paragraph type="secondary" style={{ margin: 0 }}>
                            {t.profileSetupDescription ||
                                (isBg
                                    ? "Практическите тестове и стаите на живо работят и без профил. За да създавате курсове, да предлагате промени или да гласувате, създайте профил."
                                    : "Taking practice quizzes and joining live rooms works without a profile. To create courses, propose edits, or vote with co-owners, generate a lightweight profile.")}
                        </Paragraph>

                        <Alert
                            type="info"
                            showIcon
                            message={
                                t.howProfilesWorkTitle ||
                                (isBg ? "Как работи:" : "How it works:")
                            }
                            description={
                                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                                    <li>
                                        {t.profileBulletNoEmail ||
                                            (isBg
                                                ? "Не се изискват имейл, парола или лични данни."
                                                : "No email, password, or personal details required.")}
                                    </li>
                                    <li>
                                        {t.profileBulletRecoveryCode ||
                                            (isBg
                                                ? "Получавате уникален код за възстановяване."
                                                : "You receive a unique recovery code.")}
                                    </li>
                                    <li>
                                        {t.profileBulletKeepSafe ||
                                            (isBg
                                                ? "Запазете кода, за да възстановите достъпа си на друго устройство или браузър."
                                                : "Keep that code to restore access on another device or browser.")}
                                    </li>
                                </ul>
                            }
                        />

                        {errorMessage && (
                            <Alert type="error" showIcon message={errorMessage} />
                        )}

                        <Button
                            type="primary"
                            size="large"
                            block
                            loading={creating}
                            onClick={handleCreateProfile}
                        >
                            {t.generateProfile ||
                                (isBg ? "Създай моя профил" : "Generate My Profile")}
                        </Button>

                        <Divider style={{ margin: "4px 0" }}>
                            {t.orDivider || (isBg ? "или" : "or")}
                        </Divider>

                        <Button
                            size="large"
                            block
                            icon={<KeyOutlined />}
                            onClick={() => {
                                setErrorMessage(null);
                                setMode("recover");
                            }}
                        >
                            {t.haveRecoveryCode ||
                                (isBg
                                    ? "Вече имам код за възстановяване"
                                    : "I Already Have a Recovery Code")}
                        </Button>

                        <Button
                            type="text"
                            block
                            onClick={() => navigate("/")}
                        >
                            {t.backToCourses ||
                                (isBg ? "Назад към курсовете" : "Back to Courses")}
                        </Button>
                    </Space>
                </Card>
            ) : (
                <Card>
                    <form onSubmit={handleRecoverSubmit}>
                        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                            <Space align="center" size={10}>
                                <KeyOutlined style={{ fontSize: 22, color: "#1677ff" }} />
                                <Title level={4} style={{ margin: 0 }}>
                                    {t.restoreProfileTitle ||
                                        (isBg
                                            ? "Възстановяване на съществуващ профил"
                                            : "Restore Existing Profile")}
                                </Title>
                            </Space>

                            <Paragraph type="secondary" style={{ margin: 0 }}>
                                {t.restoreProfileDescription ||
                                    (isBg
                                        ? "Въведете вашия код за възстановяване, за да възстановите профила си."
                                        : "Enter your recovery code to reconnect your existing profile and courses.")}
                            </Paragraph>

                            <Input
                                size="large"
                                placeholder="XXXX-XXXX"
                                value={recoveryInput}
                                onChange={(e) =>
                                    setRecoveryInput(e.target.value.toUpperCase())
                                }
                                allowClear
                                style={{
                                    fontFamily: "monospace",
                                    fontSize: 18,
                                    letterSpacing: 1
                                }}
                            />

                            {errorMessage && (
                                <Alert type="error" showIcon message={errorMessage} />
                            )}

                            <Button
                                type="primary"
                                htmlType="submit"
                                size="large"
                                block
                                loading={recovering}
                                disabled={!recoveryInput.trim()}
                            >
                                {t.restoreProfileAction ||
                                    (isBg ? "Възстанови профила" : "Restore Profile")}
                            </Button>

                            <Button
                                type="text"
                                block
                                onClick={() => {
                                    setErrorMessage(null);
                                    setMode("intro");
                                }}
                            >
                                {t.backAction || (isBg ? "Назад" : "Back")}
                            </Button>
                        </Space>
                    </form>
                </Card>
            )}
        </div>
    );
}