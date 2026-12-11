import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Divider,
    Form,
    Input,
    Modal,
    Space,
    Spin,
    Tooltip,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
    BookOutlined,
    CheckOutlined,
    CopyOutlined,
    EyeInvisibleOutlined,
    EyeOutlined,
    KeyOutlined,
    LogoutOutlined,
    SaveOutlined,
    TeamOutlined,
    UserOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text, Paragraph } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function ProfilePage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const {
        userId,
        recoveryCode,
        displayName,
        loading: profileLoading,
        recoverProfile,
        clearProfile,
        setDisplayName: setContextDisplayName
    } = useUserProfile();

    const [nameForm] = Form.useForm();
    const [savingName, setSavingName] = useState(false);
    const [copiedRecovery, setCopiedRecovery] = useState(false);
    const [codeVisible, setCodeVisible] = useState(false);

    // Recover Account Modal
    const [isRecoverModalOpen, setIsRecoverModalOpen] = useState(false);
    const [recoverInput, setRecoverInput] = useState("");
    const [recovering, setRecovering] = useState(false);

    // Remove / Clear Profile from Device Modal
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

    useEffect(() => {
        nameForm.setFieldsValue({ displayName: displayName || "" });
    }, [displayName, nameForm]);

    const handleCopyRecoveryCode = async () => {
        if (!recoveryCode) return;
        try {
            await navigator.clipboard.writeText(recoveryCode);
            setCopiedRecovery(true);
            message.success(
                isBg
                    ? "Кодът за възстановяване е копиран!"
                    : "Recovery code copied!"
            );
            setTimeout(() => setCopiedRecovery(false), 2000);
        } catch {
            message.error(
                isBg ? "Неуспешно копиране." : "Failed to copy code."
            );
        }
    };

    const handleSaveDisplayName = async () => {
        try {
            const values = await nameForm.validateFields();
            const nextName = String(values.displayName || "").trim();
            if (!nextName || !userId) return;

            setSavingName(true);
            const res = await fetch(`${API_BASE}/api/profile`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, displayName: nextName })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to update name");
            }

            if (typeof setContextDisplayName === "function") {
                setContextDisplayName(data.displayName || nextName);
            }
            message.success(
                isBg ? "Името е запазено!" : "Display name saved!"
            );
        } catch (err) {
            if (err?.errorFields) return;
            message.error(
                err.message ||
                (isBg
                    ? "Неуспешно запазване на името."
                    : "Could not save display name.")
            );
        } finally {
            setSavingName(false);
        }
    };

    const handleRecoverAccount = async () => {
        const code = recoverInput.trim().toUpperCase();
        if (!code) {
            message.warning(
                isBg
                    ? "Въведете код за възстановяване."
                    : "Please enter a recovery code."
            );
            return;
        }

        setRecovering(true);
        try {
            if (typeof recoverProfile === "function") {
                const result = await recoverProfile(code);
                if (!result) return;
            } else {
                const res = await fetch(`${API_BASE}/api/profile/recover`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ recoveryCode: code })
                });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data.error || "Recovery failed");
                }
            }

            message.success(
                isBg ? "Профилът е възстановен!" : "Account recovered!"
            );
            setIsRecoverModalOpen(false);
            setRecoverInput("");
            setCodeVisible(false);
        } catch (err) {
            message.error(
                err.message ||
                (isBg
                    ? "Невалиден код за възстановяване."
                    : "Invalid recovery code.")
            );
        } finally {
            setRecovering(false);
        }
    };

    const handleConfirmRemoveFromDevice = () => {
        if (typeof clearProfile === "function") {
            clearProfile();
        }
        setCodeVisible(false);
        setIsLogoutModalOpen(false);
        message.info(
            isBg
                ? "Профилът е премахнат от това устройство."
                : "Profile removed from this device."
        );
        navigate("/", { replace: true });
    };

    if (profileLoading) {
        return (
            <div style={{ padding: 56, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    const displayedRecoveryCode = recoveryCode
        ? codeVisible
            ? recoveryCode
            : "••••••••"
        : "—";

    return (
        <div
            style={{
                maxWidth: 760,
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
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/")}
                    style={{ paddingInline: 0 }}
                >
                    {isBg ? "Обратно към тестовете" : "Back to Quiz Builder"}
                </Button>

                <Space wrap>
                    <Button
                        icon={<TeamOutlined />}
                        onClick={() => navigate("/profile/courses")}
                    >
                        {isBg
                            ? "Моите съвместни курсове"
                            : "My Collaborative Courses"}
                    </Button>
                    <Button
                        icon={<BookOutlined />}
                        onClick={() => navigate("/public-courses")}
                    >
                        {isBg ? "Публични курсове" : "Public Courses"}
                    </Button>
                </Space>
            </div>

            {/* Identity & Display Name */}
            <Card style={{ marginBottom: 20 }}>
                <Space align="center" size="middle" style={{ marginBottom: 20 }}>
                    <div
                        style={{
                            width: 48,
                            height: 48,
                            borderRadius: "50%",
                            background: "#e6f4ff",
                            color: "#1677ff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 22
                        }}
                    >
                        <UserOutlined />
                    </div>
                    <div>
                        <Title level={4} style={{ margin: 0 }}>
                            {displayName ||
                                (isBg ? "Моят профил" : "My Profile")}
                        </Title>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            ID: {userId || "—"}
                        </Text>
                    </div>
                </Space>

                <Form
                    form={nameForm}
                    layout="inline"
                    onFinish={handleSaveDisplayName}
                    style={{ gap: 8, flexWrap: "wrap" }}
                >
                    <Form.Item
                        name="displayName"
                        rules={[
                            {
                                required: true,
                                message: isBg
                                    ? "Въведете име"
                                    : "Please enter a display name"
                            },
                            {
                                max: 60,
                                message: isBg
                                    ? "Максимум 60 символа"
                                    : "Max 60 characters"
                            }
                        ]}
                        style={{ marginBottom: 0, flex: "1 1 240px" }}
                    >
                        <Input
                            placeholder={
                                isBg
                                    ? "Вашето име (вижда се от съсобствениците)"
                                    : "Your display name (shown to co-owners)"
                            }
                        />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Button
                            type="primary"
                            htmlType="submit"
                            icon={<SaveOutlined />}
                            loading={savingName}
                        >
                            {isBg ? "Запази името" : "Save Name"}
                        </Button>
                    </Form.Item>
                </Form>
            </Card>

            {/* Save & Recover Code Card */}
            <Card
                title={
                    <Space size={8}>
                        <KeyOutlined />
                        <span>
                            {isBg
                                ? "Код за запазване и възстановяване"
                                : "Save & Recover Profile Code"}
                        </span>
                    </Space>
                }
            >
                <Paragraph type="secondary" style={{ marginBottom: 16 }}>
                    {isBg
                        ? "Запазете този код на сигурно място. Ако отворите приложението от друг браузър или устройство, въведете кода, за да възстановите профила и съвместните си курсове."
                        : "Save this code somewhere safe. If you open the app on another browser or device, enter this code to restore your profile and collaborative courses."}
                </Paragraph>

                <div
                    style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 16px",
                        borderRadius: 8,
                        background: "#fafafa",
                        border: "1px solid #d9d9d9",
                        marginBottom: 16
                    }}
                >
                    <Space size={10}>
                        <KeyOutlined style={{ color: "#8c8c8c" }} />
                        <Text
                            code
                            strong
                            style={{
                                fontSize: 16,
                                letterSpacing: codeVisible ? 1 : 2
                            }}
                        >
                            {displayedRecoveryCode}
                        </Text>
                    </Space>

                    <Space wrap>
                        <Button
                            icon={
                                codeVisible ? (
                                    <EyeInvisibleOutlined />
                                ) : (
                                    <EyeOutlined />
                                )
                            }
                            onClick={() => setCodeVisible((prev) => !prev)}
                            disabled={!recoveryCode}
                        >
                            {codeVisible
                                ? isBg
                                    ? "Скрий кода"
                                    : "Hide Code"
                                : isBg
                                    ? "Покажи кода"
                                    : "Show Code"}
                        </Button>

                        <Tooltip
                            title={
                                copiedRecovery
                                    ? isBg
                                        ? "Копирано"
                                        : "Copied"
                                    : isBg
                                        ? "Копирай кода"
                                        : "Copy code"
                            }
                        >
                            <Button
                                icon={
                                    copiedRecovery ? (
                                        <CheckOutlined
                                            style={{ color: "#52c41a" }}
                                        />
                                    ) : (
                                        <CopyOutlined />
                                    )
                                }
                                onClick={handleCopyRecoveryCode}
                                disabled={!recoveryCode}
                            >
                                {copiedRecovery
                                    ? isBg
                                        ? "Копирано"
                                        : "Copied"
                                    : isBg
                                        ? "Копирай"
                                        : "Copy Code"}
                            </Button>
                        </Tooltip>

                        <Button
                            type="primary"
                            icon={<KeyOutlined />}
                            onClick={() => setIsRecoverModalOpen(true)}
                        >
                            {isBg ? "Възстанови с код" : "Recover Account"}
                        </Button>
                    </Space>
                </div>

                <Alert
                    type="info"
                    showIcon
                    message={
                        isBg
                            ? "Няма пароли — кодът е единственият ключ към акаунта ви на ново устройство."
                            : "No password needed — your recovery code is the key to accessing your courses on another device."
                    }
                />

                <Divider style={{ margin: "20px 0 16px" }} />

                <div
                    style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12
                    }}
                >
                    <Space wrap>
                        <Button
                            type="primary"
                            ghost
                            icon={<TeamOutlined />}
                            onClick={() => navigate("/profile/courses")}
                        >
                            {isBg
                                ? "Към моите съвместни курсове"
                                : "Go to My Collaborative Courses"}
                        </Button>
                        <Button
                            icon={<BookOutlined />}
                            onClick={() => navigate("/public-courses")}
                        >
                            {isBg
                                ? "Разгледай публичните курсове"
                                : "Browse Public Courses"}
                        </Button>
                    </Space>

                    <Button
                        danger
                        icon={<LogoutOutlined />}
                        onClick={() => setIsLogoutModalOpen(true)}
                    >
                        {isBg ? "Изход от профила" : "Log Out of Profile"}
                    </Button>
                </div>
            </Card>

            {/* Recover Account Modal */}
            <Modal
                open={isRecoverModalOpen}
                title={
                    isBg
                        ? "Възстановяване на профил"
                        : "Recover Profile with Code"
                }
                okText={isBg ? "Възстанови" : "Recover"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={recovering}
                onOk={handleRecoverAccount}
                onCancel={() => {
                    setIsRecoverModalOpen(false);
                    setRecoverInput("");
                }}
                destroyOnClose
            >
                <Space
                    direction="vertical"
                    style={{ width: "100%", marginTop: 8 }}
                >
                    <Text type="secondary">
                        {isBg
                            ? "Въведете кода за възстановяване от другото си устройство, за да превключите към този профил."
                            : "Enter the recovery code from your other device to switch to that profile."}
                    </Text>
                    <Input
                        size="large"
                        placeholder="e.g., A1B2C3D4"
                        value={recoverInput}
                        onChange={(e) =>
                            setRecoverInput(e.target.value.toUpperCase())
                        }
                        onPressEnter={handleRecoverAccount}
                        maxLength={16}
                    />
                </Space>
            </Modal>

            {/* Confirm Log Out / Remove Profile from Device Modal */}
            <Modal
                open={isLogoutModalOpen}
                title={
                    isBg
                        ? "Изход от профила на това устройство?"
                        : "Log out of profile on this device?"
                }
                okText={isBg ? "Изход" : "Log Out"}
                okButtonProps={{ danger: true }}
                cancelText={isBg ? "Отказ" : "Cancel"}
                onOk={handleConfirmRemoveFromDevice}
                onCancel={() => setIsLogoutModalOpen(false)}
                destroyOnClose
            >
                <Space
                    direction="vertical"
                    size="middle"
                    style={{ width: "100%", marginTop: 8 }}
                >
                    <Alert
                        type="warning"
                        showIcon
                        message={
                            isBg
                                ? "Профилът и курсовете ви остават запазени на сървъра, но ще ви трябва кодът за възстановяване, за да влезете отново."
                                : "Your profile and courses remain saved on the server, but you will need your recovery code to sign back in."
                        }
                    />

                    {recoveryCode && (
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 12,
                                padding: "10px 14px",
                                borderRadius: 8,
                                background: "#fafafa",
                                border: "1px solid #d9d9d9"
                            }}
                        >
                            <div>
                                <Text
                                    type="secondary"
                                    style={{ fontSize: 12, display: "block" }}
                                >
                                    {isBg
                                        ? "Вашият код за възстановяване:"
                                        : "Your recovery code:"}
                                </Text>
                                <Text
                                    code
                                    strong
                                    style={{
                                        fontSize: 15,
                                        letterSpacing: codeVisible ? 1 : 2
                                    }}
                                >
                                    {displayedRecoveryCode}
                                </Text>
                            </div>
                            <Space size={6}>
                                <Button
                                    size="small"
                                    icon={
                                        codeVisible ? (
                                            <EyeInvisibleOutlined />
                                        ) : (
                                            <EyeOutlined />
                                        )
                                    }
                                    onClick={() => setCodeVisible((prev) => !prev)}
                                >
                                    {codeVisible
                                        ? isBg
                                            ? "Скрий"
                                            : "Hide"
                                        : isBg
                                            ? "Покажи"
                                            : "Show"}
                                </Button>
                                <Button
                                    size="small"
                                    icon={<CopyOutlined />}
                                    onClick={handleCopyRecoveryCode}
                                >
                                    {isBg ? "Копирай" : "Copy"}
                                </Button>
                            </Space>
                        </div>
                    )}
                </Space>
            </Modal>
        </div>
    );
}