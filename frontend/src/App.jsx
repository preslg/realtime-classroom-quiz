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
import CourseSelector from "./components/CourseSelector";
import QuizSetupScreen from "./components/QuizSetupScreen";
import TeacherScreen from "./components/TeacherScreen";
import StudentScreen from "./components/StudentScreen";
import PracticeScreen from "./components/PracticeScreen";
import { QuizSelectionsProvider } from "./context/QuizSelectionsContext";


const LanguageContext = createContext({
    lang: "bg",// Default to Bulgarian 
    setLang: () => { }
});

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

export default function App() {
    return (
        <QuizSelectionsProvider>
            <LanguageProvider>
                <BrowserRouter>
                    <Routes>
                        <Route path="/" element={<CourseSelector />} />
                        <Route path="/setup" element={<QuizSetupScreen />} />
                        <Route path="/teacher/:roomId" element={<TeacherRoute />} />
                        <Route path="/student" element={<StudentRoute />} />
                        <Route path="/student/:roomId" element={<StudentRoute />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                        <Route path="/practice" element={<PracticeScreen />} />
                    </Routes>
                </BrowserRouter>
            </LanguageProvider>
        </QuizSelectionsProvider>
    );
}