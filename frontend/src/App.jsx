import React, { createContext, useContext, useState } from "react";
import {
    BrowserRouter,
    Navigate,
    Route,
    Routes,
    useLocation,
    useParams,
    useSearchParams
} from "react-router-dom";
import { ConfigProvider } from "antd";
import {
    getAntdLocale,
    getSavedLang,
    saveLang
} from "./i18n";
import AppLayout from "./components/AppLayout";
import QuizBuilderLayout from "./components/QuizBuilderLayout";
import CourseSelectorPage from "./pages/CourseSelectorPage";
import QuizSetupPage from "./pages/QuizSetupPage";
import TeacherScreen from "./components/TeacherScreen";
import StudentScreen from "./components/StudentScreen";
import PracticeScreen from "./components/PracticeScreen";
import RequireProfile from "./components/RequireProfile";
import { UserProfileProvider } from "./context/UserProfileContext";
import ProfilePage from "./pages/ProfilePage";
import ProfileSetupScreen from "./pages/ProfileSetupScreen";
import CourseEditorPage from "./pages/CourseEditorPage";
import CreateCoursePage from "./pages/CreateCoursePage";
import JoinCoursePage from "./pages/JoinCoursePage";
import PublicCoursesPage from "./pages/PublicCoursesPage";
import MyCoursesPage from "./pages/MyCoursesPage";
import MyDiscussionsPage from "./pages/MyDiscussionsPage";
import { DiscussionUnreadProvider } from "./context/DiscussionUnreadContext";
import AboutPage from "./pages/AboutPage";


const LanguageContext = createContext({
    lang: "bg", // Default to Bulgarian
    setLang: () => { }
});

/**
 * Hook for accessing active UI language state (`"bg"` or `"en"`).
 *
 * @returns {{ lang: string, setLang: Function }}
 */
export function useLanguage() {
    return useContext(LanguageContext);
}

function LanguageProvider({ children }) {
    const [lang, setLangState] = useState(() => getSavedLang());

    const setLang = (nextLang) => {
        const normalized = nextLang === "bg" ? "bg" : "en";
        saveLang(normalized);
        setLangState(normalized);
    };

    return (
        <LanguageContext.Provider value={{ lang, setLang }}>
            <ConfigProvider locale={getAntdLocale(lang)}>
                {children}
            </ConfigProvider>
        </LanguageContext.Provider>
    );
}

function TeacherRoute() {
    const { roomId } = useParams();
    const location = useLocation();
    const selections = location.state?.selections || [];

    const resolvedRoomId = roomId === "new" ? undefined : roomId;

    return <TeacherScreen roomId={resolvedRoomId} selections={selections} />;
}

function StudentRoute() {
    const { roomId: paramRoomId } = useParams();
    const [searchParams] = useSearchParams();
    const roomId = paramRoomId || searchParams.get("room") || "";

    return <StudentScreen roomId={roomId} />;
}

/**
 * Root application component wiring global providers and routes using MongoDB `_id`
 * identifiers (such as `/profile/courses/:id`).
 *
 * @returns {JSX.Element}
 */
export default function App() {
    return (
        <UserProfileProvider>
            <DiscussionUnreadProvider>

                    <LanguageProvider>
                        <BrowserRouter>
                            <Routes>
                                <Route element={<AppLayout />}>
                                    {/* Public routes */}
                                    {/* Scoped quiz-builder flow: selections persist between / and /setup,
                                    and reset when navigating to other routes. */}
                                    <Route element={<QuizBuilderLayout />}>
                                        <Route path="/" element={<CourseSelectorPage />} />
                                        <Route path="/setup" element={<QuizSetupPage />} />
                                        <Route path="/teacher/:roomId" element={<TeacherRoute />} />
                                        <Route path="/practice" element={<PracticeScreen />} />
                                    </Route>
                                    
                                    <Route path="/student" element={<StudentRoute />} />
                                    <Route path="/student/:roomId" element={<StudentRoute />} />
                                    
                                    <Route path="/public-courses" element={<PublicCoursesPage />} />
                                    <Route path="/profile/setup" element={<ProfileSetupScreen />} />
                                    <Route path="/about" element={<AboutPage />} />


                                    {/* Protected routes requiring an initialized profile */}
                                    <Route
                                        path="/profile"
                                        element={
                                            <RequireProfile>
                                                <ProfilePage />
                                            </RequireProfile>
                                        }
                                    />
                                    <Route
                                        path="/profile/courses"
                                        element={
                                            <RequireProfile>
                                                <MyCoursesPage />
                                            </RequireProfile>
                                        }
                                    />
                                    <Route
                                        path="/profile/discussions"
                                        element={
                                            <RequireProfile>
                                                <MyDiscussionsPage />
                                            </RequireProfile>
                                        }
                                    />
                                    <Route
                                        path="/profile/courses/new"
                                        element={
                                            <RequireProfile>
                                                <CreateCoursePage />
                                            </RequireProfile>
                                        }
                                    />
                                    <Route
                                        path="/profile/courses/:id"
                                        element={
                                            <RequireProfile>
                                                <CourseEditorPage />
                                            </RequireProfile>
                                        }
                                    />
                                    <Route
                                        path="/join/:inviteCode"
                                        element={
                                            <RequireProfile>
                                                <JoinCoursePage />
                                            </RequireProfile>
                                        }
                                    />

                                    <Route path="*" element={<Navigate to="/" replace />} />
                                </Route>
                            </Routes>
                        </BrowserRouter>
                    </LanguageProvider>
            </DiscussionUnreadProvider>
        </UserProfileProvider>
    );
}