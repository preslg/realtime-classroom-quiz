import React from "react";
import { Link } from "react-router-dom";
import { Card, Col, Row, Space, Typography } from "antd";
import {
    ArrowRightOutlined,
    BookOutlined,
    CheckCircleOutlined,
    CommentOutlined,
    CompassOutlined,
    EditOutlined,
    PlayCircleOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text, Paragraph } = Typography;

const OVERVIEW_ITEMS = [
    {
        icon: EditOutlined,
        titleEn: "Editing",
        titleBg: "Редактиране",
        bodyEn:
            "Every participant in a course can create topics and questions. If another participant wants to modify someone else's question, a vote begins. The idea is for participants to collectively improve the quality of the whole test.",
        bodyBg:
            "Всеки участник в курс може да създава теми и въпроси. Ако друг участник иска да промени чужд въпрос, започва гласуване. Идеята е участниците колективно да подобряват качеството на целия тест."
    },
    {
        icon: CheckCircleOutlined,
        titleEn: "Practice",
        titleBg: "Упражнения",
        bodyEn:
            "Solve tests solo or together, including from courses you are not a participant in. Solo practice lets you join the course discussions.",
        bodyBg:
            "Решавайте тестове самостоятелно или заедно, включително от курсове, в които не сте участник. При самостоятелно упражнение можете да се включите в дискусиите на курса."
    },
    {
        icon: CommentOutlined,
        titleEn: "Discussions",
        titleBg: "Дискусии",
        bodyEn:
            "Discussions allow colleagues to clarify ambiguities in the created questions and work together to discover gaps in their knowledge.",
        bodyBg:
            "Дискусиите позволяват на колеги да обсъждат неясноти по създадените въпроси и заедно да откриват пропуски в знанията си."
    }
];

export default function AboutPage() {
    const { lang } = useLanguage();
    const { userId, loading: profileLoading } = useUserProfile();
    const isBg = lang === "bg";

    const hasProfile = !profileLoading && Boolean(userId);

    const routes = [
        {
            to: "/",
            icon: PlayCircleOutlined,
            titleEn: "Quiz Builder",
            titleBg: "Стартирай тест",
            descEn:
                "Combine topics from different courses when starting a test, choose how many questions you want, and launch solo or live.",
            descBg:
                "Комбинирайте теми от различни курсове при стартиране на тест, изберете брой въпроси и пуснете самостоятелно или на живо."
        },
        hasProfile
            ? {
                  to: "/profile",
                  icon: UserOutlined,
                  titleEn: "Profile",
                  titleBg: "Профил",
                  descEn:
                      "No passwords. Save your recovery code to open your profile and courses on another browser or device.",
                  descBg:
                      "Няма пароли. Запазете кода си за възстановяване, за да отворите профила и курсовете си на друго устройство или браузър."
              }
            : {
                  to: "/profile/setup",
                  icon: UserAddOutlined,
                  titleEn: "Create Profile",
                  titleBg: "Създай профил",
                  descEn:
                      "No passwords. Save your recovery code to open your profile and courses on another browser or device.",
                  descBg:
                      "Няма пароли. Запазете кода си за възстановяване, за да отворите профила и курсовете си на друго устройство или браузър."
              },
        {
            to: "/profile/courses",
            icon: TeamOutlined,
            titleEn: "My Collaborative Courses",
            titleBg: "Моите съвместни курсове",
            descEn:
                "Manage your courses through voting. Proposals pass immediately with a majority, and affected topics or questions stay locked until voting ends. If it doesn't reach a majority in 24 hours, the side with more votes wins.",
            descBg:
                "Управлявайте курсовете си чрез гласуване. Предложенията минават веднага при мнозинство, а засегнатите теми или въпроси остават заключени до края на гласуването. Ако няма мнозинство за 24 часа, печели страната с повече гласове."
        },
        {
            to: "/profile/discussions",
            icon: CommentOutlined,
            titleEn: "Discussions",
            titleBg: "Дискусии",
            descEn:
                "Browse discussions on questions you've participated in as well as other discussions across your courses. You only receive notifications and unread badges for discussions you're part of.",
            descBg:
                "Тук ще намерите дискусиите по въпроси, в които сте участвали, както и други дискусии от вашите курсове. Известия и непрочетени значки получавате само за дискусиите, в които участвате."
        },
        {
            to: "/public-courses",
            icon: CompassOutlined,
            titleEn: "Public Courses",
            titleBg: "Публични курсове",
            descEn:
                "Start tests and discuss questions from other courses, or request to join with an invite code or vote.",
            descBg:
                "Стартирайте тестове и обсъждайте въпроси от чужди курсове или поискайте достъп с код или гласуване."
        }
    ];

    return (
        <div className="collab-page-shell">
            <style>{`
                .about-route-card {
                    transition: transform 180ms ease, border-color 180ms ease, background-color 180ms ease;
                }
                .about-route-link:hover .about-route-card {
                    transform: translateY(-2px);
                    border-color: rgba(105, 177, 255, 0.45);
                }
                .about-route-arrow {
                    color: rgba(105, 177, 255, 0.65);
                    transition: transform 180ms ease, color 180ms ease;
                }
                .about-route-link:hover .about-route-arrow {
                    color: #69b1ff;
                    transform: translateX(3px);
                }
            `}</style>

            <div
                style={{
                    maxWidth: 960,
                    width: "100%",
                    margin: "0 auto",
                    paddingBottom: 56
                }}
            >
                <div style={{ marginBottom: 28 }}>
                    <Space align="center" size={10} style={{ marginBottom: 8 }}>
                        <BookOutlined style={{ fontSize: 22, color: "#69b1ff" }} />
                        <Title level={3} style={{ margin: 0, color: "#ffffff", letterSpacing: "-0.01em" }}>
                            {isBg ? "Как работи приложението" : "How It Works"}
                        </Title>
                    </Space>
                    <Paragraph
                        className="collab-navy-muted"
                        style={{ margin: 0, maxWidth: 760, fontSize: 14.5, lineHeight: 1.65 }}
                    >
                        {isBg
                            ? "Съвместно създаване на тестове по теми от курсове. При стартиране на тест могат да се комбинират теми от различни курсове. Всеки въпрос има място за дискусия."
                            : "Collaborative test creation from course topics. When starting a test, you can combine topics from different courses. Every question has a place for discussion."}
                    </Paragraph>
                </div>

                <Row gutter={[16, 16]} style={{ marginBottom: 32 }}>
                    {OVERVIEW_ITEMS.map((item) => {
                        const IconComponent = item.icon;
                        return (
                            <Col xs={24} md={8} key={item.titleEn}>
                                <div
                                    style={{
                                        height: "100%",
                                        padding: "16px 18px",
                                        borderRadius: 12,
                                        background: "rgba(9, 43, 77, 0.55)",
                                        border: "1px solid rgba(255, 255, 255, 0.12)",
                                        borderLeft: "3px solid #69b1ff"
                                    }}
                                >
                                    <Space size={8} style={{ marginBottom: 8 }}>
                                        <IconComponent style={{ color: "#69b1ff", fontSize: 16 }} />
                                        <Text strong style={{ color: "#ffffff", fontSize: 14.5 }}>
                                            {isBg ? item.titleBg : item.titleEn}
                                        </Text>
                                    </Space>
                                    <Paragraph
                                        className="collab-navy-muted"
                                        style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}
                                    >
                                        {isBg ? item.bodyBg : item.bodyEn}
                                    </Paragraph>
                                </div>
                            </Col>
                        );
                    })}
                </Row>

                <Title
                    level={5}
                    style={{
                        marginTop: 0,
                        marginBottom: 14,
                        color: "rgba(255, 255, 255, 0.85)",
                        fontWeight: 500
                    }}
                >
                    {isBg ? "Страници" : "Explore the Pages"}
                </Title>

                <Row gutter={[16, 16]}>
                    {routes.map((route) => {
                        const IconComponent = route.icon;
                        const label = isBg ? route.titleBg : route.titleEn;
                        return (
                            <Col xs={24} md={12} key={route.to}>
                                <Link
                                    to={route.to}
                                    className="about-route-link"
                                    style={{ display: "block", height: "100%", textDecoration: "none" }}
                                >
                                    <Card
                                        hoverable={false}
                                        className="collab-navy-card about-route-card"
                                        style={{ height: "100%", borderRadius: 12 }}
                                        styles={{
                                            body: {
                                                height: "100%",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: 10,
                                                padding: 20
                                            }
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: 12
                                            }}
                                        >
                                            <Space size={10}>
                                                <div
                                                    style={{
                                                        width: 32,
                                                        height: 32,
                                                        borderRadius: 8,
                                                        background: "rgba(105, 177, 255, 0.12)",
                                                        display: "flex",
                                                        alignItems: "center",
                                                        justifyContent: "center"
                                                    }}
                                                >
                                                    <IconComponent style={{ color: "#69b1ff", fontSize: 16 }} />
                                                </div>
                                                <Title level={5} style={{ margin: 0, color: "#ffffff" }}>
                                                    {label}
                                                </Title>
                                            </Space>
                                            <ArrowRightOutlined className="about-route-arrow" />
                                        </div>
                                        <Paragraph
                                            className="collab-navy-muted"
                                            style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}
                                        >
                                            {isBg ? route.descBg : route.descEn}
                                        </Paragraph>
                                    </Card>
                                </Link>
                            </Col>
                        );
                    })}
                </Row>
            </div>
        </div>
    );
}