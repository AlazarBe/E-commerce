
import { useState } from "react";
import { QuestionContext } from "./questionContext";
import {
    readArrayFromStorage,
} from "../utils/storageUtils";
import useStorageSync from "../hooks/useStorageSync";

function QuestionProvider({ children }) {
    const [initialQuestions] = useState(() => {
        const read = readArrayFromStorage("questions", []);
        const records = read.value.filter(
            (question) =>
                question &&
                typeof question === "object" &&
                !Array.isArray(question)
        );
        return {
            status: records.length === read.value.length ? read.status : "invalid",
            value: records,
            raw: read.raw,
        };
    });
    const [questions, setQuestions] = useState(initialQuestions.value);
    useStorageSync({
        key: "questions",
        value: questions,
        setValue: setQuestions,
        initialSnapshot: initialQuestions,
        fallback: [],
        normalize: (storedQuestions) => {
            if (
                !Array.isArray(storedQuestions) ||
                storedQuestions.some(
                    (question) =>
                        !question ||
                        typeof question !== "object" ||
                        Array.isArray(question)
                )
            ) {
                throw new TypeError("Stored questions are not a valid question list.");
            }
            return storedQuestions;
        },
    });

    const addQuestion = (question) => {
        setQuestions((prev) => [...prev, question]);
    };

    const answerQuestion = (id, answer) => {
        setQuestions((prev) =>
            prev.map((question) =>
                question.id === id
                    ? { ...question, answer }
                    : question
            )
        );
    };

    return (
        <QuestionContext.Provider
            value={{ questions, addQuestion, answerQuestion }}
        >
            {children}
        </QuestionContext.Provider>
    );
}

export default QuestionProvider;
