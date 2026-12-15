import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Form,
    Input,
    Space,
    Spin,
    Typography,
    message
} from "antd";
import { ArrowLeftOutlined, PlusOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text, Paragraph } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

/**
 * Typeahead discipline selector that only shows the "Create" option when
 * the typed filter matches zero existing disciplines.
 */
function DisciplineSelectorField({
    apiBase,
    disciplines,
    onDisciplineCreated,
    value,
    onChange,
    isBg
}) {
    const [open, setOpen] = useState(false);
    const [filterText, setFilterText] = useState("");
    const [creating, setCreating] = useState(false);

    const selectedDiscipline = useMemo(() => {
        if (!value) return null;
        return disciplines.find((d) => String(d._id) === String(value)) || null;
    }, [disciplines, value]);

    const trimmedFilter = filterText.trim();

    const filteredDisciplines = useMemo(() => {
        if (!trimmedFilter) return disciplines;
        const needle = trimmedFilter.toLowerCase();
        return disciplines.filter((d) =>
            String(d?.name || "").toLowerCase().includes(needle)
        );
    }, [disciplines, trimmedFilter]);

    // Show "Create" only when user typed a filter and no existing discipline matches
    const showCreateOption = Boolean(trimmedFilter) && filteredDisciplines.length === 0;

    const handleCreateDiscipline = async () => {
        if (!trimmedFilter || creating) return;
        setCreating(true);
        try {
            const res = await fetch(`${apiBase}/api/disciplines`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: trimmedFilter })
            });
            const data = await res.json();
            if (!res.ok || !data?.discipline?._id) {
                throw new Error(data?.error || "Failed to create discipline");
            }
            if (typeof onDisciplineCreated === "function") {
                onDisciplineCreated(data.discipline);
            }
            onChange?.(String(data.discipline._id));
            setFilterText("");
            setOpen(false);
            message.success(
                isBg
                    ? `Създадена нова дисциплина: "${data.discipline.name}"`
                    : `Created new discipline: "${data.discipline.name}"`
            );
        } catch (err) {
            message.error(
                err?.message ||
                    (isBg
                        ? "Неуспешно създаване на дисциплина."
                        : "Could not create discipline.")
            );
        } finally {
            setCreating(false);
        }
    };

    const displayedValue = open ? filterText : selectedDiscipline?.name || "";

    return (
        <div
            style={{ position: "relative" }}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                    setOpen(false);
                    setFilterText("");
                }
            }}
        >
            <Input
                allowClear
                size="large"
                className="collab-navy-input"
                value={displayedValue}
                placeholder={
                    isBg
                        ? "Напр. Психология (по избор)"
                        : "e.g., Psychology (optional)"
                }
                onFocus={() => {
                    setOpen(true);
                    setFilterText(selectedDiscipline?.name || "");
                }}
                onChange={(e) => {
                    const next = e.target.value;
                    setOpen(true);
                    setFilterText(next);
                    if (!next.trim()) {
                        onChange?.(undefined);
                    } else if (
                        selectedDiscipline &&
                        next.trim().toLowerCase() !==
                            selectedDiscipline.name.trim().toLowerCase()
                    ) {
                        onChange?.(undefined);
                    }
                }}
                onClear={() => {
                    setFilterText("");
                    onChange?.(undefined);
                }}
            />

            {open && (
                <div
                    className="collab-navy-combobox-dropdown"
                    style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        zIndex: 1050,
                        marginTop: 4,
                        maxHeight: 220,
                        overflowY: "auto",
                        borderRadius: 6
                    }}
                >
                    {filteredDisciplines.map((disc) => {
                        const isSelected = String(disc._id) === String(value || "");
                        return (
                            <div
                                key={disc._id}
                                tabIndex={0}
                                className={`collab-navy-combobox-option${isSelected ? " is-selected" : ""}`}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    onChange?.(String(disc._id));
                                    setFilterText("");
                                    setOpen(false);
                                }}
                            >
                                {disc.name}
                            </div>
                        );
                    })}

                    {showCreateOption && (
                        <div
                            tabIndex={0}
                            className="collab-navy-combobox-create"
                            style={{ cursor: creating ? "wait" : "pointer" }}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                handleCreateDiscipline();
                            }}
                        >
                            <PlusOutlined style={{ marginRight: 6 }} />
                            {creating
                                ? isBg
                                    ? `Създаване на "${trimmedFilter}"...`
                                    : `Creating "${trimmedFilter}"...`
                                : isBg
                                    ? `Създай нова дисциплина "${trimmedFilter}"`
                                    : `Create new discipline "${trimmedFilter}"`}
                        </div>
                    )}

                    {!trimmedFilter && filteredDisciplines.length === 0 && (
                        <div style={{ padding: "10px 12px" }}>
                            <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                                {isBg
                                    ? "Все още няма създадени дисциплини. Започнете да пишете, за да създадете първата, или оставете празно."
                                    : "No disciplines exist yet. Start typing to create one, or leave this field blank."}
                            </Text>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export default function CreateCoursePage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const { userId, loading: profileLoading } = useUserProfile();

    const [form] = Form.useForm();
    const [disciplines, setDisciplines] = useState([]);
    const [submitting, setSubmitting] = useState(false);

    const loadDisciplines = useCallback(async (signal) => {
        try {
            const res = await fetch(`${API_BASE}/api/disciplines`, { signal });
            if (!res.ok) return;
            const data = await res.json();
            if (!signal?.aborted) {
                setDisciplines(Array.isArray(data.disciplines) ? data.disciplines : []);
            }
        } catch (err) {
            if (err?.name === "AbortError") return;
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        loadDisciplines(controller.signal);
        return () => controller.abort();
    }, [loadDisciplines]);

    const handleSubmit = async (values) => {
        if (!userId) {
            message.warning(
                isBg
                    ? "Профилът все още се зарежда. Опитайте след секунда."
                    : "User profile is still loading. Please try again in a moment."
            );
            return;
        }

        setSubmitting(true);
        try {
            const payload = {
                userId,
                title: String(values.title || "").trim(),
                disciplineId: values.disciplineId || null,
                topics: []
            };

            const res = await fetch(`${API_BASE}/api/courses`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to create course");
            }

            const createdCourse = data?.course?._id ? data.course : data;
            const createdId =
                typeof createdCourse?._id === "string" ? createdCourse._id.trim() : "";

            message.success(
                isBg ? "Курсът е създаден успешно!" : "Course created successfully!"
            );

            if (createdId) {
                navigate(`/profile/courses/${encodeURIComponent(createdId)}`);
            } else {
                navigate("/profile/courses");
            }
        } catch (err) {
            message.error(
                err.message ||
                    (isBg
                        ? "Неуспешно създаване на курс."
                        : "Failed to create course.")
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (profileLoading) {
        return (
            <div className="collab-page-shell" style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    return (
        <div className="collab-page-shell">
            <div
                style={{
                    maxWidth: 720,
                    width: "100%",
                    margin: "0 auto",
                    paddingBottom: 48
                }}
            >
                <Button
                    type="text"
                    className="collab-navy-ghost-btn"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/profile/courses")}
                    style={{ paddingInline: 8, marginBottom: 16 }}
                >
                    {isBg ? "Обратно към моите курсове" : "Back to My Courses"}
                </Button>

                <Card className="collab-navy-card" styles={{ body: { padding: 24 } }}>
                    <Title level={3} style={{ marginTop: 0, marginBottom: 6, color: "#ffffff" }}>
                        {isBg ? "Създаване на нов курс" : "Create a New Course"}
                    </Title>
                    <Paragraph className="collab-navy-muted" style={{ marginBottom: 20 }}>
                        {isBg
                            ? "Създайте съвместен курс за теми и въпроси. След създаване ще можете да добавяте теми, да каните съсобственици с код и да генерирате тестове."
                            : "Create a collaborative course for topics and quiz questions. Once created, you can add topics, invite co-owners with a code, and generate quizzes."}
                    </Paragraph>

                    <Alert
                        type="info"
                        showIcon
                        style={{ marginBottom: 24 }}
                        message={
                            isBg
                                ? "Как работят дисциплините"
                                : "How disciplines work"
                        }
                        description={
                            <span style={{ color: "rgba(255, 255, 255, 0.85)" }}>
                                {isBg
                                    ? "Дисциплината е по избор и не е задължителна. В списъка няма предварително зададени дисциплини - напишете име, за да потърсите съществуваща. Опцията за създаване на нова дисциплина ще се появи само ако търсенето не върне съвпадения."
                                    : "A discipline is optional - you can leave it empty. There are no predefined disciplines; type to filter existing ones. A create option appears only when your filter matches no existing disciplines."}
                            </span>
                        }
                    />

                    <Form
                        form={form}
                        layout="vertical"
                        onFinish={handleSubmit}
                        initialValues={{ title: "", disciplineId: undefined }}
                    >
                        <Form.Item
                            name="title"
                            label={
                                <span style={{ color: "#ffffff" }}>
                                    {isBg ? "Заглавие на курса" : "Course Title"}
                                </span>
                            }
                            rules={[
                                {
                                    required: true,
                                    message: isBg
                                        ? "Моля, въведете заглавие на курса."
                                        : "Please enter a course title."
                                }
                            ]}
                        >
                            <Input
                                size="large"
                                className="collab-navy-input"
                                placeholder={
                                    isBg
                                        ? "Напр. Когнитивна психология"
                                        : "e.g., Cognitive Psychology"
                                }
                            />
                        </Form.Item>

                        <Form.Item
                            name="disciplineId"
                            label={
                                <span style={{ color: "#ffffff" }}>
                                    {isBg
                                        ? "Дисциплина (по избор)"
                                        : "Discipline (optional)"}
                                </span>
                            }
                            extra={
                                <span className="collab-navy-muted">
                                    {isBg
                                        ? "Оставете празно, ако курсът не принадлежи към конкретна дисциплина, или изберете / създайте дисциплина."
                                        : "Leave blank if no discipline fits yet, or pick / create one when no match is shown."}
                                </span>
                            }
                        >
                            <DisciplineSelectorField
                                apiBase={API_BASE}
                                disciplines={disciplines}
                                onDisciplineCreated={(createdDisc) => {
                                    setDisciplines((prev) =>
                                        prev.some(
                                            (d) =>
                                                String(d._id) ===
                                                String(createdDisc._id)
                                        )
                                            ? prev
                                            : [...prev, createdDisc]
                                    );
                                }}
                                isBg={isBg}
                            />
                        </Form.Item>

                        <Space style={{ marginTop: 8 }}>
                            <Button
                                type="primary"
                                htmlType="submit"
                                size="large"
                                loading={submitting}
                            >
                                {isBg ? "Създай курс" : "Create Course"}
                            </Button>
                            <Button
                                size="large"
                                className="collab-navy-cancel-btn"
                                onClick={() => navigate("/profile/courses")}
                            >
                                {isBg ? "Отказ" : "Cancel"}
                            </Button>
                        </Space>
                    </Form>
                </Card>
            </div>
        </div>
    );
}