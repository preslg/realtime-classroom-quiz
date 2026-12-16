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

const PROFILE_SETUP_STYLES = `
.profile-setup-shell {
    flex: 1;
    min-height: 100%;
    width: 100%;
    padding: 32px 16px 56px;
    background: var(--collab-page-bg, #0c294a);
    box-sizing: border-box;
}

.profile-setup-card.collab-navy-card {
    border-radius: 12px !important;
}

.profile-setup-card .ant-card-body {
    padding: 24px;
}

@media (max-width: 575px) {
    .profile-setup-card .ant-card-body {
        padding: 18px 16px;
    }
}

.profile-setup-icon-badge {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.profile-setup-icon-badge--blue {
    background: var(--collab-navy-surface, #092b4d);
    border: 1px solid rgba(22, 119, 255, 0.5);
    color: var(--collab-navy-text-light, #91caff);
}

.profile-setup-icon-badge--green {
    background: rgba(82, 196, 26, 0.16);
    border: 1px solid rgba(82, 196, 26, 0.5);
    color: #95de64;
}

.profile-setup-code-box {
    background: var(--collab-navy-surface, #092b4d);
    border: 1px dashed rgba(149, 222, 100, 0.55);
    border-radius: 8px;
    padding: 14px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
}

.profile-setup-code-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: 2px;
    color: #95de64 !important;
    background: transparent !important;
    border: none !important;
    padding: 0 !important;
    user-select: all;
}

.profile-setup-checkbox.ant-checkbox-wrapper {
    color: rgba(255, 255, 255, 0.88);
    line-height: 1.45;
}

.profile-setup-checkbox .ant-checkbox-inner {
    background-color: var(--collab-navy-surface, #092b4d);
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16));
}

.profile-setup-primary-btn.ant-btn-primary,
.profile-setup-primary-btn.ant-btn-primary:hover,
.profile-setup-primary-btn.ant-btn-primary:focus-visible {
    background-color: var(--collab-navy-accent, #1677ff) !important;
    border-color: var(--collab-navy-accent, #1677ff) !important;
    color: #ffffff !important;
    font-weight: 600;
}

.profile-setup-primary-btn.ant-btn-primary:hover {
    filter: brightness(1.08);
}

.profile-setup-primary-btn.ant-btn-primary:disabled,
.profile-setup-primary-btn.ant-btn-primary.ant-btn-disabled {
    background-color: var(--collab-navy-surface, #092b4d) !important;
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: rgba(255, 255, 255, 0.4) !important;
}

.profile-setup-card .ant-divider-horizontal.ant-divider-with-text {
    color: rgba(255, 255, 255, 0.65);
    border-block-start-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16));
}
`;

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
        <div className="profile-setup-shell">
            <style>{PROFILE_SETUP_STYLES}</style>

            <div
                style={{
                    maxWidth: 520,
                    margin: "0 auto",
                    width: "100%",
                    boxSizing: "border-box"
                }}
            >
                {createdProfile ? (
                    <Card className="collab-navy-card profile-setup-card">
                        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                            <Space align="center" size={12}>
                                <span className="profile-setup-icon-badge profile-setup-icon-badge--green">
                                    <CheckCircleOutlined style={{ fontSize: 20 }} />
                                </span>
                                <Title level={4} style={{ margin: 0, color: "#ffffff" }}>
                                    {t.profileCreatedTitle ||
                                        (isBg
                                            ? "Профилът е създаден — запазете кода си"
                                            : "Profile Created — Save Your Code")}
                                </Title>
                            </Space>

                            <Paragraph
                                className="collab-navy-muted"
                                style={{ margin: 0, lineHeight: 1.55 }}
                            >
                                {t.recoveryCodeWarning ||
                                    (isBg
                                        ? "Този код за възстановяване е единственият начин да възстановите профила и достъпа си до курсовете, ако изчистите данните на браузъра или смените устройството."
                                        : "We do not require an email or password. This recovery code is the only way to restore your profile and course access if you clear browser data or switch devices.")}
                            </Paragraph>

                            <div className="profile-setup-code-box">
                                <Text code className="profile-setup-code-value">
                                    {createdProfile.recoveryCode}
                                </Text>

                                <Button
                                    className="collab-navy-action-btn"
                                    icon={<CopyOutlined />}
                                    onClick={handleCopyCode}
                                >
                                    {t.copyCode || (isBg ? "Копирай" : "Copy")}
                                </Button>
                            </div>

                            <Checkbox
                                className="profile-setup-checkbox"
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
                                className="profile-setup-primary-btn"
                                disabled={!codeSavedConfirmed}
                                onClick={handleContinueAfterCreation}
                            >
                                {t.continueAction || (isBg ? "Продължи" : "Continue")}
                            </Button>
                        </Space>
                    </Card>
                ) : mode === "intro" ? (
                    <Card className="collab-navy-card profile-setup-card">
                        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                            <Space align="center" size={12}>
                                <span className="profile-setup-icon-badge profile-setup-icon-badge--blue">
                                    <LockOutlined style={{ fontSize: 20 }} />
                                </span>
                                <Title level={4} style={{ margin: 0, color: "#ffffff" }}>
                                    {t.profileSetupTitle ||
                                        (isBg
                                            ? "Необходим е профил за създаване и съвместна работа"
                                            : "Profile Required to Create & Collaborate")}
                                </Title>
                            </Space>

                            <Paragraph
                                className="collab-navy-muted"
                                style={{ margin: 0, lineHeight: 1.55 }}
                            >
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
                                className="profile-setup-primary-btn"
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
                                className="collab-navy-action-btn"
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
                                className="collab-navy-ghost-btn"
                                onClick={() => navigate("/")}
                            >
                                {t.backToCourses ||
                                    (isBg ? "Назад към курсовете" : "Back to Courses")}
                            </Button>
                        </Space>
                    </Card>
                ) : (
                    <Card className="collab-navy-card profile-setup-card">
                        <form onSubmit={handleRecoverSubmit}>
                            <Space direction="vertical" size="middle" style={{ width: "100%" }}>
                                <Space align="center" size={12}>
                                    <span className="profile-setup-icon-badge profile-setup-icon-badge--blue">
                                        <KeyOutlined style={{ fontSize: 20 }} />
                                    </span>
                                    <Title level={4} style={{ margin: 0, color: "#ffffff" }}>
                                        {t.restoreProfileTitle ||
                                            (isBg
                                                ? "Възстановяване на съществуващ профил"
                                                : "Restore Existing Profile")}
                                    </Title>
                                </Space>

                                <Paragraph
                                    className="collab-navy-muted"
                                    style={{ margin: 0, lineHeight: 1.55 }}
                                >
                                    {t.restoreProfileDescription ||
                                        (isBg
                                            ? "Въведете вашия код за възстановяване, за да възстановите профила си."
                                            : "Enter your recovery code to reconnect your existing profile and courses.")}
                                </Paragraph>

                                <Input
                                    size="large"
                                    className="collab-navy-input"
                                    placeholder="XXXX-XXXX"
                                    value={recoveryInput}
                                    onChange={(e) =>
                                        setRecoveryInput(e.target.value.toUpperCase())
                                    }
                                    allowClear
                                    style={{
                                        fontFamily:
                                            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                                        fontSize: 18,
                                        letterSpacing: 2,
                                        textAlign: "center"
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
                                    className="profile-setup-primary-btn"
                                    loading={recovering}
                                    disabled={!recoveryInput.trim()}
                                >
                                    {t.restoreProfileAction ||
                                        (isBg ? "Възстанови профила" : "Restore Profile")}
                                </Button>

                                <Button
                                    type="text"
                                    block
                                    className="collab-navy-ghost-btn"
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
        </div>
    );
}