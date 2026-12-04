import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Segmented, Space, Typography } from "antd";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import ProfileModal from "./ProfileModal";

export default function TopHeader() {
    const navigate = useNavigate();
    const { lang, setLang } = useLanguage();
    const { recoveryCode, loading } = useUserProfile();
    const [profileOpen, setProfileOpen] = useState(false);

    const isBg = lang === "bg";

    return (
        <>
            <header
                style={{
                    width: "100%",
                    background: "#ffffff",
                    borderBottom: "1px solid #e8e8e8",
                    padding: "10px 24px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    position: "sticky",
                    top: 0,
                    zIndex: 100
                }}
            >
                <Typography.Text
                    strong
                    onClick={() => navigate("/")}
                    style={{ fontSize: 16, cursor: "pointer", userSelect: "none" }}
                >
                    Quiz App
                </Typography.Text>

                <Space size="small" wrap>
                    <Button
                        size="small"
                        loading={loading}
                        onClick={() => setProfileOpen(true)}
                    >
                        {isBg ? "Профил" : "Profile"}
                        {recoveryCode ? ` · ${recoveryCode}` : ""}
                    </Button>

                    <Segmented
                        size="small"
                        value={lang}
                        onChange={setLang}
                        options={[
                            { label: "EN", value: "en" },
                            { label: "БГ", value: "bg" }
                        ]}
                    />
                </Space>
            </header>

            <ProfileModal
                open={profileOpen}
                onClose={() => setProfileOpen(false)}
            />
        </>
    );
}