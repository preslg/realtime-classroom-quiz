import React, { useState } from "react";
import { Alert, Button, Divider, Input, Modal, Space, Typography } from "antd";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Text } = Typography;

export default function ProfileModal({ open, onClose, onRecovered }) {
    const { lang } = useLanguage();
    const {
        displayName,
        recoveryCode,
        loading,
        recovering,
        error,
        recoverProfile,
        clearError
    } = useUserProfile();

    const [codeInput, setCodeInput] = useState("");
    const [statusMsg, setStatusMsg] = useState("");

    const isBg = lang === "bg";

    const handleRecover = async () => {
        setStatusMsg("");
        const result = await recoverProfile(codeInput);
        if (result) {
            setCodeInput("");
            setStatusMsg(
                isBg
                    ? `Профилът е възстановен (${result.courses.length} персонализирани курса).`
                    : `Profile restored (${result.courses.length} custom courses loaded).`
            );
            if (typeof onRecovered === "function") {
                onRecovered(result);
            }
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={
                <Button onClick={onClose}>
                    {isBg ? "Затвори" : "Close"}
                </Button>
            }
            centered
            destroyOnClose
            title={isBg ? "Профил и код за възстановяване" : "Profile & Recovery Code"}
        >
            <Space direction="vertical" style={{ width: "100%" }} size="middle">
                <div>
                    <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>
                        {isBg ? "Текущ профил" : "Current Profile"}
                    </Text>
                    <Text strong>{loading ? "..." : displayName}</Text>
                </div>

                <div>
                    <Text type="secondary" style={{ display: "block", marginBottom: 6 }}>
                        {isBg
                            ? "Запази този код, за да отвориш курсовете си на друго устройство:"
                            : "Save this code to access your courses on another device:"}
                    </Text>
                    <div
                        style={{
                            padding: "10px 14px",
                            borderRadius: 8,
                            background: "#f5f5f5",
                            border: "1px solid #d9d9d9",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center"
                        }}
                    >
                        <Text
                            code
                            copyable={Boolean(recoveryCode)}
                            style={{ fontSize: 16, fontWeight: 600 }}
                        >
                            {loading ? "..." : recoveryCode || "—"}
                        </Text>
                    </div>
                </div>

                <Divider style={{ margin: "4px 0" }} />

                <div>
                    <Text strong style={{ display: "block", marginBottom: 6 }}>
                        {isBg ? "Възстанови от друго устройство" : "Recover on another device"}
                    </Text>
                    <Space.Compact style={{ width: "100%" }}>
                        <Input
                            value={codeInput}
                            onChange={(e) => {
                                if (error) clearError();
                                setCodeInput(e.target.value.toUpperCase());
                            }}
                            onPressEnter={handleRecover}
                            placeholder={isBg ? "Въведи код за възстановяване" : "Enter recovery code"}
                            disabled={recovering}
                        />
                        <Button
                            type="primary"
                            loading={recovering}
                            disabled={!codeInput.trim()}
                            onClick={handleRecover}
                        >
                            {isBg ? "Възстанови" : "Recover"}
                        </Button>
                    </Space.Compact>
                </div>

                {error && <Alert type="error" showIcon message={error} />}
                {!error && statusMsg && <Alert type="success" showIcon message={statusMsg} />}
            </Space>
        </Modal>
    );
}