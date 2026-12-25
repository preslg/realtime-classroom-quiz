import { Outlet } from "react-router-dom";
import { QuizSelectionsProvider } from "../context/QuizSelectionsContext";

function QuizBuilderLayout() {
    return (
        <QuizSelectionsProvider>
            <Outlet />
        </QuizSelectionsProvider>
    );
}

export default QuizBuilderLayout;