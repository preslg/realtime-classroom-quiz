import React, { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Button, ConfigProvider, Drawer, Menu, Segmented, Space } from "antd";
import {
    AppstoreOutlined,
    BookOutlined,
    CloseOutlined,
    CommentOutlined,
    InfoCircleOutlined,
    MenuFoldOutlined,
    MenuOutlined,
    MenuUnfoldOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

/**
 * Collapsible inline navigation menu for Quiz Builder, Profile, My Collaborative Courses,
 * My Discussions, Public Courses, and About / How It Works, including mobile drawer trigger,
 * styled EN/BG switcher, active route selection, and live open-vote / unread-discussion badges.
 */
export function CollaborativeInlineNav({
    openVotesCount = 0,
    unreadDiscussionsCount = 0,
    isMobile = false,
    open = false,
    onClose,
    collapsed = false,
    onToggleCollapsed,
    onOpenMobileNav
}) {
    const navigate = useNavigate();
    const location = useLocation();
    const { lang, setLang } = useLanguage();
    const { userId, loading } = useUserProfile();
    const isBg = lang === "bg";

    const selectedKey = useMemo(() => {
        if (location.pathname === "/" || location.pathname.startsWith("/setup")) {
            return "quiz-builder";
        }
        if (location.pathname.startsWith("/profile/courses")) {
            return "collaborative-courses";
        }
        if (location.pathname.startsWith("/profile/discussions")) {
            return "discussions";
        }
        if (location.pathname.startsWith("/profile/setup")) {
            return "profile-setup";
        }
        if (location.pathname.startsWith("/profile")) {
            return "profile";
        }
        if (location.pathname.startsWith("/public-courses")) {
            return "public-courses";
        }
        if (location.pathname.startsWith("/about")) {
            return "about";
        }
        return "";
    }, [location.pathname]);

    const items = useMemo(() => {
        const isDesktopCollapsed = !isMobile && collapsed;
        const badgeOffset = isDesktopCollapsed ? [0, 8] : [0, -3];

        const quizBuilderItem = {
            key: "quiz-builder",
            icon: <AppstoreOutlined />,
            label: isBg ? "Създай тест" : "Quiz Builder",
            onClick: () => {
                navigate("/");
                onClose?.();
            }
        };

        const aboutItem = {
            key: "about",
            icon: <InfoCircleOutlined />,
            label: isBg ? "Как работи" : "How It Works",
            onClick: () => {
                navigate("/about");
                onClose?.();
            }
        };

        if (!loading && !userId) {
            return [
                quizBuilderItem,
                {
                    key: "profile-setup",
                    icon: <UserAddOutlined />,
                    label: isBg ? "Създай профил" : "Create Profile",
                    onClick: () => {
                        navigate("/profile/setup");
                        onClose?.();
                    }
                },
                {
                    key: "public-courses",
                    icon: <BookOutlined />,
                    label: isBg ? "Публични курсове" : "Public Courses",
                    onClick: () => {
                        navigate("/public-courses");
                        onClose?.();
                    }
                },
                aboutItem
            ];
        }

        return [
            quizBuilderItem,
            {
                key: "profile",
                icon: <UserOutlined />,
                label: isBg ? "Профил" : "Profile",
                onClick: () => {
                    navigate("/profile");
                    onClose?.();
                }
            },
            {
                key: "collaborative-courses",
                icon:
                    openVotesCount > 0 ? (
                        <Badge
                            className="collab-navy-badge"
                            count={openVotesCount}
                            size="small"
                            offset={badgeOffset}
                        >
                            <TeamOutlined />
                        </Badge>
                    ) : (
                        <TeamOutlined />
                    ),
                label: (
                    <Space size={8}>
                        <span>
                            {isBg
                                ? "Моите съвместни курсове"
                                : "My Collaborative Courses"}
                        </span>
                    </Space>
                ),
                onClick: () => {
                    navigate("/profile/courses");
                    onClose?.();
                }
            },
            {
                key: "discussions",
                icon:
                    unreadDiscussionsCount > 0 ? (
                        <Badge
                            className="collab-navy-badge"
                            count={unreadDiscussionsCount}
                            size="small"
                            offset={badgeOffset}
                        >
                            <CommentOutlined />
                        </Badge>
                    ) : (
                        <CommentOutlined />
                    ),
                label: isBg ? "Моите дискусии" : "My Discussions",
                onClick: () => {
                    navigate("/profile/discussions");
                    onClose?.();
                }
            },
            {
                key: "public-courses",
                icon: <BookOutlined />,
                label: isBg ? "Публични курсове" : "Public Courses",
                onClick: () => {
                    navigate("/public-courses");
                    onClose?.();
                }
            },
            aboutItem
        ];
    }, [
        collapsed,
        isBg,
        isMobile,
        loading,
        navigate,
        onClose,
        openVotesCount,
        unreadDiscussionsCount,
        userId
    ]);

    const langSwitcher = (
        <ConfigProvider
            theme={{
                components: {
                    Segmented: {
                        trackBg: "rgba(255, 255, 255, 0.12)",
                        itemSelectedBg: "#1677ff",
                        itemSelectedColor: "#ffffff",
                        itemColor: "rgba(255, 255, 255, 0.75)",
                        itemHoverColor: "#ffffff",
                        itemHoverBg: "rgba(255, 255, 255, 0.18)"
                    }
                }
            }}
        >
            <Segmented
                size="small"
                value={lang}
                onChange={setLang}
                options={[
                    { label: "EN", value: "en" },
                    { label: "БГ", value: "bg" }
                ]}
            />
        </ConfigProvider>
    );

    const desktopMenuBody = (
        <div
            style={{
                width: collapsed ? 80 : 256,
                flexShrink: 0,
                background: "var(--collab-navy-bg)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                transition: "width 0.2s ease"
            }}
        >
            <div>
                <div
                    style={{
                        padding: "12px 12px 8px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: collapsed ? "center" : "space-between",
                        gap: 8
                    }}
                >
                    <Button
                        type="primary"
                        onClick={onToggleCollapsed}
                        aria-label={collapsed ? "Expand menu" : "Collapse menu"}
                    >
                        {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                    </Button>

                    {!collapsed && langSwitcher}
                </div>

                <Menu
                    mode="inline"
                    theme="dark"
                    selectedKeys={selectedKey ? [selectedKey] : []}
                    inlineCollapsed={collapsed}
                    items={items}
                />
            </div>

            {collapsed && (
                <div
                    style={{
                        padding: "12px 8px 16px",
                        display: "flex",
                        justifyContent: "center"
                    }}
                >
                    {langSwitcher}
                </div>
            )}
        </div>
    );

    if (isMobile) {
        return (
            <>
                <div
                    style={{
                        position: "fixed",
                        top: 12,
                        left: 12,
                        zIndex: 100
                    }}
                >
                    <Badge
                        className="collab-navy-badge"
                        count={openVotesCount + unreadDiscussionsCount}
                        size="small"
                    >
                        <Button
                            type="primary"
                            icon={<MenuOutlined />}
                            onClick={onOpenMobileNav}
                            aria-label="Open navigation menu"
                        />
                    </Badge>
                </div>

                <Drawer
                    open={open}
                    onClose={onClose}
                    placement="left"
                    width={260}
                    styles={{
                        header: { display: "none" },
                        body: {
                            padding: 0,
                            background: "var(--collab-navy-bg)",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            height: "100%"
                        }
                    }}
                >
                    <div>
                        <div
                            style={{
                                padding: "12px 16px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                borderBottom: "1px solid rgba(255, 255, 255, 0.08)"
                            }}
                        >
                            <Button
                                type="text"
                                icon={<CloseOutlined style={{ color: "#ffffff" }} />}
                                onClick={onClose}
                                aria-label={isBg ? "Затвори менюто" : "Close navigation menu"}
                            />
                            {langSwitcher}
                        </div>

                        <Menu
                            mode="inline"
                            theme="dark"
                            selectedKeys={selectedKey ? [selectedKey] : []}
                            items={items}
                        />
                    </div>
                </Drawer>
            </>
        );
    }

    return desktopMenuBody;
}